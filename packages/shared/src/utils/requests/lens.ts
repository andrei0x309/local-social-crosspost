import { chains } from '@lens-chain/sdk/viem'
import { immutable, StorageClient } from '@lens-chain/storage-client'
import { image, MediaImageMimeType, textOnly } from '@lens-protocol/metadata'
import EthereumProvider from '@walletconnect/ethereum-provider'
import { createWalletClient, custom, type Address, type EIP1193Provider, type Hex } from 'viem'
import { sendEip712Transaction, sendTransaction } from 'viem/zksync'
import type { IMainStore } from '../../types/store'
import { LENS_ACCOUNT_KEY } from './local-posting-storage'

const LENS_API_URL = 'https://api.lens.xyz/graphql'
const WALLETCONNECT_PROJECT_ID = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID
const LENS_CHAIN = chains.mainnet
const storageClient = StorageClient.create()
const imageMimeTypes: MediaImageMimeType[] = [
    MediaImageMimeType.AVIF,
    MediaImageMimeType.BMP,
    MediaImageMimeType.GIF,
    MediaImageMimeType.HEIC,
    MediaImageMimeType.JPEG,
    MediaImageMimeType.PNG,
    MediaImageMimeType.SVG_XML,
    MediaImageMimeType.TIFF,
    MediaImageMimeType.WEBP,
    MediaImageMimeType.X_MS_BMP
]

const getImageMimeType = (mimeType: string): MediaImageMimeType | undefined =>
    imageMimeTypes.find((supportedType) => supportedType === mimeType)

interface WalletProvider extends EIP1193Provider {
    connect?: () => Promise<unknown>
    disconnect?: () => Promise<void>
    connected?: boolean
}

declare global {
    interface Window {
        ethereum?: EIP1193Provider
    }
}

interface LensTransaction {
    chainId: number
    data: Hex
    from: Address
    gasLimit: string
    maxFeePerGas: string
    maxPriorityFeePerGas: string
    nonce: number
    to: Address
    value: string
    customData?: {
        paymasterParams?: {
            paymaster?: Address
            paymasterInput?: Hex
        }
    }
}

let walletConnectProvider: WalletProvider | undefined

const getWalletProvider = async (): Promise<WalletProvider> => {
    if (typeof window === 'undefined') throw new Error('Lens wallets are available in a browser context.')
    if (window.ethereum) return window.ethereum as WalletProvider
    if (!WALLETCONNECT_PROJECT_ID) {
        throw new Error('Set VITE_WALLETCONNECT_PROJECT_ID to connect a Lens wallet on this device.')
    }

    if (!walletConnectProvider) {
        walletConnectProvider = await EthereumProvider.init({
            projectId: WALLETCONNECT_PROJECT_ID,
            chains: [LENS_CHAIN.id],
            showQrModal: true
        }) as WalletProvider
    }
    return walletConnectProvider
}

const requestAddress = async (provider: WalletProvider, interactive: boolean) => {
    if (
        provider === walletConnectProvider
        && !provider.connected
        && (interactive || localStorage.getItem(LENS_ACCOUNT_KEY))
    ) {
        await provider.connect?.()
    } else if (interactive) {
        await provider.request({ method: 'eth_requestAccounts' })
    }

    const accounts = await provider.request({ method: 'eth_accounts' }) as string[]
    const address = accounts[0]
    if (!address) throw new Error('No wallet account was authorized for Lens.')
    return address as Address
}

const ensureLensNetwork = async (provider: WalletProvider) => {
    const chainId = `0x${LENS_CHAIN.id.toString(16)}`
    try {
        await provider.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId }]
        })
    } catch (error) {
        if (!(error && typeof error === 'object' && 'code' in error && error.code === 4902)) {
            throw error
        }
        await provider.request({
            method: 'wallet_addEthereumChain',
            params: [{
                chainId,
                chainName: LENS_CHAIN.name,
                nativeCurrency: LENS_CHAIN.nativeCurrency,
                rpcUrls: LENS_CHAIN.rpcUrls.default.http,
                blockExplorerUrls: LENS_CHAIN.blockExplorers?.default.url
                    ? [LENS_CHAIN.blockExplorers.default.url]
                    : undefined
            }]
        })
    }
}

const requestLensApi = async <T>(query: string, variables: Record<string, unknown>): Promise<T> => {
    const response = await fetch(LENS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables })
    })
    const result = await response.json() as {
        data?: T
        errors?: Array<{ message?: string }>
    }
    if (!response.ok || result.errors?.length || !result.data) {
        const message = result.errors?.map((error) => error.message).filter(Boolean).join('; ')
        throw new Error(message || `Lens API request failed (${response.status} ${response.statusText}).`)
    }
    return result.data
}

const uploadPostMetadata = async (content: string, media: Array<{ lens?: unknown }>) => {
    const files = media
        .map((item) => item.lens)
        .filter((item): item is File => typeof File !== 'undefined' && item instanceof File)
    if (files.length > 10) throw new Error('Lens posts support up to ten image attachments.')
    if (files.some((file) => !file.type.startsWith('image/'))) {
        throw new Error('Lens currently supports image attachments from this composer.')
    }
    if (files.some((file) => file.type && !getImageMimeType(file.type))) {
        throw new Error('One or more image types are not supported by Lens.')
    }

    const acl = immutable(LENS_CHAIN.id)
    const attachments = await Promise.all(files.map(async (file) => {
        const upload = await storageClient.uploadFile(file, { acl })
        return {
            item: upload.uri,
            type: getImageMimeType(file.type) || MediaImageMimeType.JPEG
        }
    }))
    const metadata = attachments.length
        ? image({
            content,
            title: content.slice(0, 80) || 'LocalCrosspost post',
            image: attachments[0],
            ...(attachments.length > 1 ? { attachments: attachments.slice(1) } : {})
        })
        : textOnly({ content })
    const upload = await storageClient.uploadAsJson(metadata, { acl })
    if (!upload.uri) throw new Error('Lens storage did not return a metadata URI.')
    return upload.uri
}

const waitForTransaction = async (hash: string) => {
    const query = `query TransactionStatus($request: TransactionStatusRequest!) {
      transactionStatus(request: $request) {
        ... on FinishedTransactionStatus { blockTimestamp }
        ... on PendingTransactionStatus { blockTimestamp }
        ... on NotIndexedYetStatus { reason }
        ... on FailedTransactionStatus { reason }
      }
    }`
    const start = Date.now()
    let delay = 1000
    while (Date.now() - start < 60000) {
        const data = await requestLensApi<{
            transactionStatus?: { __typename: string; reason?: string }
        }>(query, { request: { txHash: hash } })
        const status = data.transactionStatus
        if (status?.__typename === 'FinishedTransactionStatus') return
        if (status?.__typename === 'FailedTransactionStatus') {
            throw new Error(status.reason || 'Lens transaction failed.')
        }
        await new Promise((resolve) => setTimeout(resolve, delay))
        delay = Math.min(delay * 2, 10000)
    }
    throw new Error('Lens transaction confirmation timed out. Check the transaction before retrying.')
}

const getPostId = async (hash: string) => {
    const query = `query PostByTransaction($request: PostRequest!) {
      post(request: $request) {
        ... on Post { id }
      }
    }`
    const data = await requestLensApi<{
        post?: { id?: string }
    }>(query, { request: { txHash: hash } })
    return data.post?.id
}

export const connectLens = async (store: IMainStore) => {
    const provider = await getWalletProvider()
    const address = await requestAddress(provider, true)
    await ensureLensNetwork(provider)
    localStorage.setItem(LENS_ACCOUNT_KEY, address)
    store.userData.connected ??= {
        farcaster: false,
        lens: false,
        bsky: false,
        threads: false,
        mastodon: false
    }
    store.userData.connected.lens = true
    return address
}

export const disconnectLens = async (store: IMainStore) => {
    localStorage.removeItem(LENS_ACCOUNT_KEY)
    if (store.userData.connected) store.userData.connected.lens = false
    if (walletConnectProvider?.connected) await walletConnectProvider.disconnect?.()
}

export const submitLensPost = async ({
    content,
    media = [],
    replyTo
}: {
    content: string
    media?: Array<{ lens?: unknown }>
    replyTo?: string
}): Promise<{ hash: string; id?: string }> => {
    const provider = await getWalletProvider()
    const address = await requestAddress(provider, false)
    await ensureLensNetwork(provider)
    const walletClient = createWalletClient({
        account: address,
        chain: LENS_CHAIN,
        transport: custom(provider)
    })
    const contentUri = await uploadPostMetadata(content, media)
    const mutation = `mutation CreatePost($request: CreatePostRequest!) {
      post(request: $request) {
        ... on PostResponse { hash }
        ... on SelfFundedTransactionRequest {
          raw { chainId data from gasLimit maxFeePerGas maxPriorityFeePerGas nonce to value }
        }
        ... on SponsoredTransactionRequest {
          raw {
            chainId data from gasLimit maxFeePerGas maxPriorityFeePerGas nonce to value
            customData { paymasterParams { paymaster paymasterInput } }
          }
        }
        ... on TransactionWillFail { reason }
      }
    }`
    const data = await requestLensApi<{
        post?: {
            __typename: string
            hash?: string
            raw?: LensTransaction
            reason?: string
        }
    }>(mutation, {
        request: {
            contentUri,
            ...(replyTo ? { commentOn: { post: replyTo } } : {})
        }
    })
    const transaction = data.post
    if (!transaction) throw new Error('Lens API did not return a post transaction.')
    if (transaction.__typename === 'TransactionWillFail') {
        throw new Error(transaction.reason || 'Lens rejected the post.')
    }

    let hash = transaction.hash
    if (transaction.raw) {
        const raw = transaction.raw
        const baseTransaction = {
            account: address,
            chainId: raw.chainId,
            data: raw.data,
            gas: BigInt(raw.gasLimit),
            maxFeePerGas: BigInt(raw.maxFeePerGas),
            maxPriorityFeePerGas: BigInt(raw.maxPriorityFeePerGas),
            nonce: raw.nonce,
            to: raw.to,
            value: BigInt(raw.value)
        }
        if (transaction.__typename === 'SponsoredTransactionRequest') {
            const paymasterParams = raw.customData?.paymasterParams
            if (!paymasterParams?.paymaster || !paymasterParams.paymasterInput) {
                throw new Error('Lens returned incomplete sponsored transaction data.')
            }
            hash = await sendEip712Transaction(walletClient, {
                ...baseTransaction,
                paymaster: paymasterParams.paymaster,
                paymasterInput: paymasterParams.paymasterInput
            })
        } else if (transaction.__typename === 'SelfFundedTransactionRequest') {
            hash = await sendTransaction(walletClient, baseTransaction)
        } else {
            throw new Error(`Unsupported Lens transaction response: ${transaction.__typename}.`)
        }
    }
    if (!hash) throw new Error('Lens did not return a transaction hash.')
    await waitForTransaction(hash)
    return { hash, id: await getPostId(hash) }
}
