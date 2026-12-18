import { chains } from '@lens-chain/sdk/viem'
import { immutable, StorageClient } from '@lens-chain/storage-client'
import { image, MediaImageMimeType, textOnly } from '@lens-protocol/metadata'
import EthereumProvider from '@walletconnect/ethereum-provider'
import { Capacitor } from '@capacitor/core'
import { createWalletClient, custom, stringToHex, type Address, type EIP1193Provider, type Hex } from 'viem'
import { sendEip712Transaction, sendTransaction } from 'viem/zksync'
import type { IMainStore } from '../../types/store'
import {
    clearLensAuthSession,
    getStoredLensAuthSession,
    saveLensAuthSession,
    type LensAuthSession
} from './local-posting-storage'
import { walletConnectStorage } from './walletconnect-storage'

const LENS_API_URL = 'https://api.lens.xyz/graphql'
const WALLETCONNECT_PROJECT_ID = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID
const LENS_APP_ADDRESS = '0xCa01Da446811d76aa7aD885e5fa39DF2031096cB'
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

export interface LensAvailableAccount {
    address: Address
    owner: Address
    handle?: string
    name?: string
    avatarUrl?: string
}

export interface LensAccountChoices {
    walletAddress: Address
    accounts: LensAvailableAccount[]
}

class LensApiError extends Error {
    constructor(message: string, readonly status: number) {
        super(message)
    }
}

const isAlreadyEnabledSignlessError = (message: string) =>
    /signless.{0,30}already|already.{0,30}signless/i.test(message)

const getLensAvatarUrl = (picture?: string | null) => {
    if (!picture) return undefined
    if (picture.startsWith('ipfs://')) {
        return `https://ipfs.io/ipfs/${picture.slice(7).replace(/^ipfs\//, '')}`
    }
    if (picture.startsWith('ar://')) return `https://arweave.net/${picture.slice(5)}`
    return /^https?:\/\//i.test(picture) ? picture : undefined
}

let walletConnectProvider: WalletProvider | undefined
let lensRefreshPromise: Promise<LensAuthSession> | undefined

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
            showQrModal: true,
            ...(Capacitor.getPlatform() === 'android' ? { storage: walletConnectStorage } : {})
        }) as WalletProvider
    }
    return walletConnectProvider
}

const requestAddress = async (provider: WalletProvider, interactive: boolean) => {
    if (
        provider === walletConnectProvider
        && !provider.connected
        && (interactive || await getStoredLensAuthSession())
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

export const signWalletMessage = async (message: string): Promise<string> => {
    const provider = await getWalletProvider()
    const address = await requestAddress(provider, true)
    const signature = await provider.request({ method: 'personal_sign', params: [stringToHex(message), address] })
    if (typeof signature !== 'string') throw new Error('The wallet did not return a signature.')
    return signature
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

const requestLensApi = async <T>(
    query: string,
    variables: Record<string, unknown>,
    accessToken?: string
): Promise<T> => {
    const headers = new Headers({ 'Content-Type': 'application/json' })
    if (accessToken) headers.set('X-Access-Token', accessToken)
    const response = await fetch(LENS_API_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({ query, variables })
    })
    let result: {
        data?: T
        errors?: Array<{ message?: string }>
    }
    try {
        result = await response.json() as typeof result
    } catch {
        throw new LensApiError(
            `Lens API returned an unreadable response (${response.status} ${response.statusText}).`,
            response.status
        )
    }
    if (!response.ok || result.errors?.length || !result.data) {
        const message = result.errors?.map((error) => error.message).filter(Boolean).join('; ')
        throw new LensApiError(
            message || `Lens API request failed (${response.status} ${response.statusText}).`,
            response.status
        )
    }
    return result.data
}

const refreshLensSession = (session: LensAuthSession): Promise<LensAuthSession> => {
    if (!lensRefreshPromise) {
        lensRefreshPromise = (async () => {
            const mutation = `mutation Refresh($request: RefreshRequest!) {
              refresh(request: $request) {
                __typename
                ... on AuthenticationTokens { accessToken refreshToken }
                ... on ForbiddenError { reason }
              }
            }`
            const data = await requestLensApi<{
                refresh?: {
                    __typename: string
                    accessToken?: string
                    refreshToken?: string
                    reason?: string
                }
            }>(mutation, { request: { refreshToken: session.refreshToken } })
            const result = data.refresh
            if (
                result?.__typename !== 'AuthenticationTokens'
                || !result.accessToken
                || !result.refreshToken
            ) {
                await clearLensAuthSession()
                throw new Error(
                    result?.reason || 'Your Lens session expired. Reconnect your wallet and sign in again.'
                )
            }

            const refreshed = {
                ...session,
                accessToken: result.accessToken,
                refreshToken: result.refreshToken
            }
            await saveLensAuthSession(refreshed)
            return refreshed
        })().finally(() => {
            lensRefreshPromise = undefined
        })
    }
    return lensRefreshPromise
}

const accessTokenExpiresSoon = (accessToken: string) => {
    const payload = accessToken.split('.')[1]
    if (!payload) return true
    try {
        const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
        const claims = JSON.parse(atob(base64)) as { exp?: number }
        return !claims.exp || Date.now() >= claims.exp * 1000 - 60_000
    } catch {
        return true
    }
}

const getValidLensSession = async () => {
    const session = await getStoredLensAuthSession()
    if (!session) throw new Error('Connect and sign in to your Lens account before posting.')
    return accessTokenExpiresSoon(session.accessToken)
        ? refreshLensSession(session)
        : session
}

const requestAuthenticatedLensApi = async <T>(
    query: string,
    variables: Record<string, unknown>
): Promise<T> => {
    let session = await getValidLensSession()
    try {
        return await requestLensApi<T>(query, variables, session.accessToken)
    } catch (error) {
        if (!(error instanceof LensApiError) || error.status !== 401) throw error
        session = await refreshLensSession(session)
        return requestLensApi<T>(query, variables, session.accessToken)
    }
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
            image: attachments[0]!,
            ...(attachments.length > 1 ? { attachments: attachments.slice(1) } : {})
        })
        : textOnly({ content })
    const upload = await storageClient.uploadAsJson(metadata, { acl })
    if (!upload.uri) throw new Error('Lens storage did not return a metadata URI.')
    return upload.uri
}

const createLensWalletClient = (provider: WalletProvider, address: Address) =>
    createWalletClient({
        account: address,
        chain: LENS_CHAIN,
        transport: custom(provider)
    })

const submitLensTransaction = async (
    walletClient: ReturnType<typeof createLensWalletClient>,
    address: Address,
    transaction: LensTransaction,
    sponsored: boolean
) => {
    const baseTransaction = {
        account: address,
        chainId: transaction.chainId,
        data: transaction.data,
        gas: BigInt(transaction.gasLimit),
        maxFeePerGas: BigInt(transaction.maxFeePerGas),
        maxPriorityFeePerGas: BigInt(transaction.maxPriorityFeePerGas),
        nonce: transaction.nonce,
        to: transaction.to,
        value: BigInt(transaction.value)
    }

    if (!sponsored) return sendTransaction(walletClient, baseTransaction)

    const paymasterParams = transaction.customData?.paymasterParams
    if (!paymasterParams?.paymaster || !paymasterParams.paymasterInput) {
        throw new Error('Lens returned incomplete sponsored transaction data.')
    }
    return sendEip712Transaction(walletClient, {
        ...baseTransaction,
        paymaster: paymasterParams.paymaster,
        paymasterInput: paymasterParams.paymasterInput
    })
}

const waitForTransaction = async (hash: string) => {
    const query = `query TransactionStatus($request: TransactionStatusRequest!) {
      transactionStatus(request: $request) {
        __typename
        ... on FinishedTransactionStatus { blockTimestamp }
        ... on PendingTransactionStatus { blockTimestamp }
        ... on NotIndexedYetStatus { reason }
        ... on FailedTransactionStatus { reason }
      }
    }`
    const start = Date.now()
    let delay = 1000
    while (Date.now() - start < 60000) {
        const data = await requestAuthenticatedLensApi<{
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

const enableLensSignless = async (
    walletClient: ReturnType<typeof createLensWalletClient>,
    address: Address
) => {
    const mutation = `mutation EnableSignless {
      enableSignless {
        __typename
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
    let data: {
        enableSignless?: {
            __typename: string
            raw?: LensTransaction
            reason?: string
        }
    }
    try {
        data = await requestAuthenticatedLensApi(mutation, {})
    } catch (error) {
        if (error instanceof LensApiError && isAlreadyEnabledSignlessError(error.message)) return
        throw error
    }
    const result = data.enableSignless
    if (result?.__typename === 'TransactionWillFail') {
        if (result.reason && isAlreadyEnabledSignlessError(result.reason)) return
        throw new Error(result.reason || 'Lens could not enable Signless for this account.')
    }
    if (
        (result?.__typename !== 'SelfFundedTransactionRequest'
            && result?.__typename !== 'SponsoredTransactionRequest')
        || !result.raw
    ) {
        throw new Error('Lens returned an unsupported Signless transaction response.')
    }

    const hash = await submitLensTransaction(
        walletClient,
        address,
        result.raw,
        result.__typename === 'SponsoredTransactionRequest'
    )
    await waitForTransaction(hash)
}

const getPostId = async (hash: string) => {
    const query = `query PostByTransaction($request: PostRequest!) {
      post(request: $request) {
        ... on Post { id }
      }
    }`
    const data = await requestAuthenticatedLensApi<{
        post?: { id?: string }
    }>(query, { request: { txHash: hash } })
    return data.post?.id
}

export const getLensAccounts = async (): Promise<LensAccountChoices> => {
    const provider = await getWalletProvider()
    const walletAddress = await requestAddress(provider, true)
    await ensureLensNetwork(provider)
    const query = `query AccountsAvailable($request: AccountsAvailableRequest!) {
      accountsAvailable(request: $request) {
        items {
          ... on AccountManaged {
            account {
              address owner
              username { value localName namespace }
              metadata { name picture }
            }
          }
          ... on AccountOwned {
            account {
              address owner
              username { value localName namespace }
              metadata { name picture }
            }
          }
        }
      }
    }`
    const data = await requestLensApi<{
        accountsAvailable?: {
            items?: Array<{
                account?: {
                    address: Address
                    owner: Address
                    username?: {
                        value?: string | null
                        localName?: string | null
                        namespace?: string | null
                    } | null
                    metadata?: {
                        name?: string | null
                        picture?: string | null
                    } | null
                }
            }>
        }
    }>(query, {
        request: {
            managedBy: walletAddress,
            includeOwned: true,
            hiddenFilter: 'NONE_HIDDEN',
            pageSize: 'FIFTY'
        }
    })
    const accounts = (data.accountsAvailable?.items ?? [])
        .flatMap((item) => item.account ? [item.account] : [])
        .filter((account, index, list) =>
            list.findIndex((candidate) => candidate.address.toLowerCase() === account.address.toLowerCase()) === index
        )
        .filter((account) => account.owner.toLowerCase() === walletAddress.toLowerCase())
        .map((account) => {
            const username = account.username
            const handle = username?.value || (
                username?.localName
                    ? `${username.localName}${username.namespace ? `.${username.namespace.replace(/^\./, '')}` : ''}`
                    : undefined
            )
            return {
                address: account.address,
                owner: account.owner,
                handle,
                name: account.metadata?.name || undefined,
                avatarUrl: getLensAvatarUrl(account.metadata?.picture)
            }
        })
    if (!accounts.length) {
        throw new Error('No Lens accounts owned by this wallet were found. Signless requires account-owner access.')
    }
    return { walletAddress, accounts }
}

export const connectLens = async (
    store: IMainStore,
    walletAddress: Address,
    account: LensAvailableAccount
) => {
    if (account.owner.toLowerCase() !== walletAddress.toLowerCase()) {
        throw new Error('Signless can only be enabled by the Lens account owner.')
    }
    const provider = await getWalletProvider()
    const connectedAddress = await requestAddress(provider, false)
    if (connectedAddress.toLowerCase() !== walletAddress.toLowerCase()) {
        throw new Error('The active wallet changed. Connect it again and choose a Lens account.')
    }
    await ensureLensNetwork(provider)
    const walletClient = createLensWalletClient(provider, connectedAddress)
    const challengeMutation = `mutation Challenge($request: ChallengeRequest!) {
      challenge(request: $request) { id text }
    }`
    const challengeData = await requestLensApi<{
        challenge?: { id: string; text: string }
    }>(challengeMutation, {
        request: {
            accountOwner: {
                account: account.address,
                owner: connectedAddress,
                app: LENS_APP_ADDRESS
            }
        }
    })
    const challenge = challengeData.challenge
    if (!challenge?.id || !challenge.text) {
        throw new Error('Lens did not return an authentication challenge.')
    }
    const signature = await walletClient.signMessage({
        account: connectedAddress,
        message: challenge.text
    })
    const authenticateMutation = `mutation Authenticate($request: SignedAuthChallenge!) {
      authenticate(request: $request) {
        __typename
        ... on AuthenticationTokens { accessToken refreshToken }
        ... on ForbiddenError { reason }
      }
    }`
    const authenticationData = await requestLensApi<{
        authenticate?: {
            __typename: string
            accessToken?: string
            refreshToken?: string
            reason?: string
        }
    }>(authenticateMutation, { request: { id: challenge.id, signature } })
    const authentication = authenticationData.authenticate
    if (
        authentication?.__typename !== 'AuthenticationTokens'
        || !authentication.accessToken
        || !authentication.refreshToken
    ) {
        throw new Error(authentication?.reason || 'Lens authentication failed.')
    }

    const authSession = {
        accountAddress: account.address,
        walletAddress: connectedAddress,
        accessToken: authentication.accessToken,
        refreshToken: authentication.refreshToken,
        accountHandle: account.handle,
        accountName: account.name,
        accountAvatarUrl: account.avatarUrl
    }
    await saveLensAuthSession(authSession)
    try {
        await enableLensSignless(walletClient, connectedAddress)
    } catch (error) {
        await clearLensAuthSession()
        throw error
    }
    store.userData.connected ??= {
        farcaster: false,
        lens: false,
        bsky: false,
        x: false,
        threads: false,
        mastodon: false
    }
    store.userData.connected.lens = true
    return account.address
}

export const disconnectLens = async (store: IMainStore) => {
    await clearLensAuthSession()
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
    const contentUri = await uploadPostMetadata(content, media)
    const mutation = `mutation CreatePost($request: CreatePostRequest!) {
      post(request: $request) {
        __typename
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
    const data = await requestAuthenticatedLensApi<{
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
    if (transaction.__typename !== 'PostResponse') {
        throw new Error('Lens did not process this post as Signless. Reconnect and enable Signless before posting.')
    }
    const hash = transaction.hash
    if (!hash) throw new Error('Lens did not return a transaction hash.')
    await waitForTransaction(hash)
    return { hash, id: await getPostId(hash) }
}
