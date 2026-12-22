import type { AppKit } from '@reown/appkit'
import type { Config, signTypedData as TsignTypedData } from '@wagmi/core'
import type { Chain, TypedData, TypedDataDomain } from 'viem'
import type { IMainStore } from '../types/store'
import { fetchWAuth } from './auth'
import { config } from './config'

export const metadata = {
  name: 'LocalCrosspost',
  description: 'Local-first cross-posting app',
  url: 'https://crosspost.pages.dev/',
  icons: [
    'data:image/x-icon;base64,iVBORw0KGgoAAAANSUhEUgAAAN8AAADeCAYAAAC9pdWJAAAACXBIWXMAAAsSAAALEgHS3X78AAAUjElEQVR4nO2dW6hcVZrHd1133U4lATWXQ1IJkVahc+knGYxhnky6x9DMtI0NrSiMF5pE0KYFwaB0E0EIMwoqjY4POtpgRGnG2E3ik2hkCAxMEvtBG8WUh5OLCklOVZ3adR/+J7XP1KlTl1211957rbX/Pwh4SarWXlm/8631rW+tHel0OgaRm/Pnz9/b6XQ2Om1kJBK5uHXr1mP8a5UbyhcgtlSmae5GK2Kx2M2RSCTX/bXdblkqlcL/c9zQVqtlWJa1/O+dTufrTqdTxq9Wq/UV/lutVjtDSYOF8vlAsVjcYxjGPyYSiZshWDQa3QC5JpVKNLakkLPdbl+CmI1GA3J+XCgUTqnZ2+pA+Tzgm2++eRzRDKLFYrHdyWQym0gklGl/o9Ew6vV6pdVqnYGQiJLbtm17UYKmaQXlEwCmj4lE4s5EIrEnGo3uymazyj9TP5VKxWi322cbjcapRqPxKaer7qF8U1IsFg+bprknHo/vSaVS2SCnj37Tna5Wms3mqVqtdqpQKBwJzcMLhPJNwNzc3PPJZHJPLBa7Q8foNi2Iiq1W6zPLsk5QROdQvjHMzc09lEgk7kGEy9K4sVQqlaWI2Gg03tu8efPrkjc3UCjfAJCdTCQSkG5/Op1eH6YppSgwNa1Wq5cbjcaJRqPxOrOnq6F8PdhRLpPJ7FMpOyk7yJ4uLi6eZDRcCeXrruVSqdQ96XR6O6Ocd3Sj4deWZUHCp3R9TqeEWr6udA/mcrn1EjQnVJTL5cuWZb0RZglDKR+lk4cwSxgq+SidvIRRwlDIh0RKKpU6Qunkpyvh4TAkZrSWD1sG6XT65Uwms4uJFHVAYmZxcfFstVo9pPMWhZbyFYvFQiKR+H0ul3uAWwbqgi2Kcrn8ZqPReLZQKBR1ez7t5Jufn38inU4/mU6nHR8+JXJTrVYvVqvVo7Ozsy/o9FeljXyIdqlU6k/ZbPYOTjH1A1PRSqWC+tFf6xIFtZAP0S6TyfwhlUrlJGgO8RDLssqLi4vP6BAFlZaP0S6c6BIFlZUP2we5XO4FRrvwgihYLpefUHVbQkn5Lly48EY+n3+A0Y4gCi4sLLy5adOmB1XrDKXkwzQznU7/18zMzC4JmkMkolQqYV/w5ypNQ5WRb35+/meZTOYYp5lkGN1kzL2zs7N/VaGTohK0YSwXL158ZmZm5i8Uj4wC4wPjBONFhY6SPvJdunTpRC6X28f1HXEK1oHlcvnkhg0b9svcadLKZ28j5PP5OyRoDlGQhYUFqbcjpJQP4s3MzHyUTqd/JEFziMJUq9W/l0qlu2QUULo1HxIrFI+IAuMI4wnjSrZOlSryoYNyudw7yWRyRoLmEI2o1+ulcrn8K5kyodJEPopHvATjCuNLpggohXwUj/iBbAIGLh/FI34ik4CBykfxSBDIImBg8lE8EiQyCBiIfBSPyEDQAvouX/dkwgsUj8gAxiHGI8al383xVT5WrhAZsTfi/RbQV/lM03yV4hEZwbjE+PSzab7Jd/HixffWrFmzz6/vI2RSMD4xTv3qOF/k657H+4Uf30WIGzBO/ToP6Ll83RPov+N5PKICGKcYr35kQD0trO4mWP6bt0cT1cAt2aVS6R+8PIrkaeTDZUcUj6gIxi3Gr5dN90w+XO/HW8aIymD8Yhx79QieTDu7B2L/ovMbgj755JMV/75r1y5kywJrj19cu3bNeOutt5a+7cCBA0ah4PvetK/gTUmlUumfvDgHKFw+ndd5EO7ll182Pvzww4H/f8eOHcb999+/9EtHEc+dO2fcdddduBtl+b/dd999xtNPP621hF6t/4TLh32StWvXarWtgJ/2Dz/88FDp+tmyZYvx2muvGXv37vWzmZ6zb98+49NPPx34NbpLePXq1fc3btx4j8jPFLrmw9uCdNvPw0/722+/3bF44NtvvzX279+/PD3TATzLMPHA22+/bdx2223GI488gtmPNs9tg3GN8S3yM4VFPkw38/n833S62BYRD+JBpml59dVXl6ahKjNNPxw8eNA4fPiwVtNv3Ii9sLDwY1HTT2GRL5lM/ptuN0pjqulGPPDkk08qHwmwzp20H1555RXjlltuWZo56ALGN8a5qMcREvnwuq5169b9h05VLEiuYOooAqyHsAZUEfzgwHRyWvL5vPHll19qEwFxG/aVK1ceFvFaMiGRL5VKHdGtfAw/7UWB9RCmbiqCyO0GZEbPnj2r5LMPAuMc413EZ7mWD5uQuVxuvYjGyMQkCRYnfPDBB8r1AaK/6H7QAYx3EZvvruQrFot7stnsv+jUscaADXQRqLj2cRv1jO60U7ctF4Bxj/Hv5jNcyWea5mFeB+EM1eTDtPvzzz93/TlHjx4V0h7ZwLjH+HfTrKnl674TnYdjNQTr0yNH3C9r7IofXcH4hwfTPt7U8pmmeYhn9JyjUuUHxOstIZsWXaOeDcY/PJj2z08lH2zPZDLanlhAkbRoVJEPWwvYo3MLtld0XOv1Aw+mjX5Tyafj1kIv2JPClEkkOAGgAigPcwuSLKjzDANuth4mlm9ubu55HbcW+jl0aOrZxCog8s6dO71oplCOHz8+sn7TKY899pj2R416gQ/wYtI/N3GFy/fff38pDPKJqOu0OXbsmBKR79Zbb3X9vDjR8cUXXwhrkyqUy+XLN95444ZJmjtR5AtL1DO6U08RJWFY+6gg3nPPPSfkB42qZXRumSb6TSSfaZpiih0VAQkDnEqYFkw3Vcj4Icny0ksvuf6cO++8MxRJlmFM6odj+XTPcA4D+1QQEEmESUDE++ijj5QoKEbUE7G1ENaoZzNp5tOxfMlk8sGw7utBwNOnTy8JNQ5EO6zxMBBVEA+ldCj8dovuV0k4AX7AE6e/31HCBTVs69at+1TnC5GcgkQMiqSxPrJrQDHokM3ElEuFrGYvo66GcIpux4bcgAuXrly5cmehUDg17mMcyafjvSzk+tUQjz76qOue0OG0vkic3vcyVj4dr4cg1yM4Tpq7XeshyXLy5En2aA9Or5sYu+aLRqO/oXj6gVMLIpIsYalkmQT4Am/G/ZGx8qVSKaHXpZHgwdYCMpxuCUv95jQ48WakfEi0mKa5PciHIOIRdUhW91MLboA34w7bjpQvmUw+zgynXoi6GgL1m8xuDgfewJ9Rv2dkwiUsdZxhgvWb/jGu3nNo5Dt//vy96XSa4mnENPdvDiLslSxOgT/waNhvHyqfaZq/5El1fRB1NcTdd9/NJItDuifdfznsdw+VLx6Pu7qZicgFr4YIhlEeDZSPU069wM1pIq6GYP3m5Iyaeg6UL5lM/pRTTn0QsbWAJIvI0/1hoVts/dNBjztQvkQiwSmnJoi6GgJRj1sL0zHMp1VbDd1azvOpVErahyHOEHUVBus33WFZFtbbW/trPVdFvm4tpxpPRUYiamuBSRZ3wKdBtZ6r5EskErvlfxwyDlFXQ6B+U7UzijIyyKtV8sViMcqnASKuhmD9pjgGebVCvm4hNbcYFEfU1RC6vdY5SOBVf6H1Cvmi0ejdLKRWH24tyAe8gl+9DVshXzwevzncXaQ+uBpCxKu9WL8pnn6/VsgXi8Uon8Jga0FE1GP9pjf0+9U/7QzdvZw6IeJqCCZZvKPfr2X5UH/G/T11EXU1RNhecuIn8Ku3znNZvlgs9hPWc6qLiFd7McniLfALntlf0ivfRG9YIfKArQUR9ZuYbnJrwVt6PVuWLx6Pc3NdUUREPdRvqvICT5Xp9WxZvkgkwsinIKzfVItez3rlY2WLYoi6GuLgwYOs3/SJXs+W5GOmU02wpydiawFlZMQfejOeS/J1Op2NzHSqBes31QSewTfDli+ZTLKyRTFEVLLgXYLcWvAf27cl+SKRCF+EohCi6jeZZAkG2zfKpxis31SfFfKxoFodRNy/yfrNYLF9c/xOdhI8ou7fZP2mHHDaqRCiDsnyhZbB0r/m4zv4JAdJFlH1myRYbN847VQAJFlEHBdi/aZcUD4F4Ku99ITySY6oQ7Ko32SSRS4on+SIOC7E+k05oXwSI+olJzwkKydLL0r54YcfOtlsNux9IRWiXnKC+s3Tp09r1z8qU6lUjBtuuCESxS26yWQy7P0hHTwkqy/wDd5FC4XCqXq9Hvb+kA4cGXIL6zflBL7BO675JEXEWo/iyQ3l0xheDSE3lI+QgKB8hAQE5SMkICgfIQGxJF+73T7LvwBC/MH2jZGPkICgfIQExJJ8zWbzDP8CCPEH2zdGPkICYkm+Vqt1iX8BhPiD7Zs97aR8hPiE7duSfNFo9H8ajQb7nhCPgWfwzbDl47EiQvzBPk5k9CZcOp3O1+x/Qryl17Nl+drtNtd9hHhMr2fL8rVara/Y8YR4S69ny/I1Gg3KR4jH9HrWu8n+MTOehHhH16+P7S9Ylq+b8ayw7wnxBvhlZzqN/vKydrvNqSchHtHv1wr5WGBNiHf0+7VCvlqtRvkI8Yh+v1bIF41G/2xZFvueEMHAK/jV+6kr5CsUCsVms8lKF0IEA6/gV++nrjrPx3UfIeIZ5NUq+SzLOsW+J0Qsg7xaJd+2bdtexCuMCCFigE/waqx8xvX6s8/Y74SIYZhPA+Wr1+ucehIiiGE+DZSv3W5/yDpPQtwDj+DToA8aKB/qz2q1GrccCHEJPOqt5+xl6NWB9Xr9BDueEHeM8miofM1m8x1OPQmZHvgDj4Z9wFD5OPUkxB2jppzGuBurLct6j/1PyHSM82ekfO12+48stCZkcuAN/Bn1B0fKh0LQWq12kn1PyGTAm/5C6n7Gviil0Wi812q12PWEOAS+wJtxv3usfJs3b369Wq1eZscT4gz4Am/G/WZHrwir1+tMvBDiEKe+OJKv2WwetSyrzM4nZDTwBL446SZH8mHhaFkWEy+EjAGejEu02Dh+M229Xn+RFS+EDAd+wBOnXeRYPuzULy4uMvoRMgT4MaqipZ+J3sleq9WOMPoRshp4AT8m6ZqJ5GP0I2Qwk0Y9Y1L5DEY/QlYxTdQzppGP0Y+QlUwT9Yxp5DMY/QhZZtqoZ0wrH6MfIdeZNuoZ08pnXI9+j7LqhYQZjH94MG0XTC0fdvGr1er7HH0krGD8O61mGcTU8oFNmzY9WC6XeeKBhA6Me4x/N8/tSj7jeug9zPN+JExgvGPcu31k1/Lh3FKlUuH18iQ0YLw7Oa83DtfyGdej31P1er3E4Ud0B+Mc413EYwqRD6nWcrn8nyI+ixCZwTifdmuhHyHygdnZ2UOlUums5H2nDFu2bHHd1LVr14amv/wA4xvjXNRXCZPPuJ56PcTppxj27t3r6nMg786dO+V5IMXBuMb4FvkUQuXj9FMcR48eNXbs2DHV5+XzeePdd9+V88EUReR00ybS6XSE98bly5dP5fP5O4R/cAg5fvy4ce7cOccPvmbNGuPAgQP4QRj2rhPGwsLCZ+vXr98j+nM9ka9YLBby+fzfUqlUTviHE+IjKCFbWFj4sZtKlmEInXbaoKHlcvkJbr4TlcH4xTj2QjzDq8hnc+HChTfWrVv3gGdfQIiHXLly5U23JWSj8FQ+g+s/oiherfN68WTa2YtlWb+uVqt/9/p7CBEFxivGrdcd6rl83aNHT3D/j6hAdz/Ps3VeL57LZ1yvfvnrwsLCb5mAITKD8YlxivHqRzN9kc/onn4olUrPUkAiIxiXGJ8iTis4xfOESz+XLl06sWbNmn2+fikhY7h27drJDRs27Pezn3yLfDZ4QDyo399LyDCCEM8IIvLZfPfdd2dmZmZ2BfLlhHTBSYWbbrppdxD94Xvks6lWqz/nFgQJEow/jMOgmhCYfEjllkqluyggCQKMO4w/P7YUhhGYfAYFJAEhg3hG0PIZFJD4jCziGTLIZ1BA4hMyiWfIIp/RIyAKWiVoDtEMjCuZxDOC3GoYBTfiiUiC2scbhzSRrxd01NWrV99nKRpxA8YPxpGM4hmyygc2btx4D2tBybTYtZoYR7J2opTTzl7m5uYeyufz/55MJmfkaRWRGRwLwukEP4ukp0F6+cD8/PzP0un0C+l0+kcSNIdITDej+a+ir/nzAiXkM7o3opmm+SoTMWQYSKzgZZUyZTRHoYx8NvPz8y/PzMwcTCQScjSIBA7ei14qlV4ReZW7Hygnn/H/09DX0+n0RgmaQwKkWq1erFarD/l1+lwkSspn9ExDc7ncvlgsJkGLiJ9079RUaprZj7Ly2czPzz+RyWT+wNuxwwNukV5cXHxmdnb2BZUfWnn5jG4UTKVSf8pms3cwCuoLoh3eCotr/VSNdr1oIZ8No6C+6BLtetFKPoNrQe3QYW03DO3ks0FlTCqVeiqXy22Xo0VkUsrl8teWZT0ve6XKtGgrn83c3NzzuVzuIKei6oApZrlcfmXz5s1P6fyc2stndKeiiUTi9+l0+heUUF4gXbVafb/RaDyr2xRzEKGQz8ZeD2YymX2skJEHVKgsLi5qua4bRajksykWi3tM0zxMCYOlR7ojKhRCiyaU8tlAwmQy+XgqldrH6ah/YHppWdbJer3+Yhilswm1fDb2mjCRSOzP5XLr5WiVfpTL5cuNRuNEWNZ046B8fSA7aprm/lQqtYtTUvdgamlZ1tlarXZC9+zlpFC+IdhTUkTDbDablbKRElOpVCqIcmGfWo6C8jmgWCweNk0TSRqsDaVvb1BYlmXUajUkUE4VCoUj4ewF51C+CcDaMBqN/iaZTO6JxWK7GRGvR7hWq3WmXq+farfbf+RazjmUzwV2RISIpmmuD8MaEWu4Wq12GcIxwrmD8gkCa8R4PP6reDy+GzImk8msDjJCtnq9vhTdms0mfr3DNZwYKJ9HQMZoNHp3PB6/ORaL3RyNRndhvSjzSQucIMC6rd1un221Wl81m82v2u32h5TNGyifj5w/f/7eWCz2k1gstgERMhKJ5CKRyHYI6WciB4JBtE6n83Wn0ykjorVarUutVut/t27dekyCrgoFlE8CkMhpt9v/jJaYprn0imKIiYjZ2zpEz3GtRdTq/XdEMAiGf67Vame6n/NnJkYCxjCM/wNFlMidfLPwdgAAAABJRU5ErkJggg==',
  ],
}

type TwgConfig = {
  wagmiConfig: Config
  appKit: AppKit
  wgamiC: typeof import('@wagmi/core')
  chains: Chain[]
} | null

let wgConfig: TwgConfig = null

const isChain = (value: unknown): value is Chain =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'number' &&
  'name' in value &&
  typeof value.name === 'string' &&
  'nativeCurrency' in value &&
  typeof value.nativeCurrency === 'object' &&
  value.nativeCurrency !== null &&
  'rpcUrls' in value &&
  typeof value.rpcUrls === 'object' &&
  value.rpcUrls !== null

const uniqueChains = (chains: Chain[]) =>
  chains.filter(
    (chain, index) => chains.findIndex(({ id }) => id === chain.id) === index,
  )

const nonEmptyChains = (chains: Chain[]): [Chain, ...Chain[]] => {
  const [firstChain, ...remainingChains] = chains
  if (!firstChain) {
    throw new Error('No EVM chains are available for the wallet configuration.')
  }

  return [firstChain, ...remainingChains]
}

export const getConfig = async (
  localWeb3Libs: ReturnType<typeof web3Libs>,
  neededChains?: Chain[],
) => {
  if (wgConfig && !neededChains) {
    return wgConfig
  }

  const {
    appKit: appKitModule,
    wagmiAdapter: wagmiAdapterModule,
    wgamiCore,
    wgamiChains,
  } = localWeb3Libs
  const [appKitLib, adapterLib, wgamiC, chainsLib] = await Promise.all([
    appKitModule,
    wagmiAdapterModule,
    wgamiCore,
    wgamiChains,
  ])
  const chainCandidates: unknown[] = Object.values(chainsLib)
  const allChainsArr = uniqueChains(chainCandidates.filter(isChain))
  const chains = nonEmptyChains(neededChains ?? allChainsArr)
  const wagmiAdapter = new adapterLib.WagmiAdapter({
    projectId: config.PROJECT_ID,
    networks: chains,
  })
  const wagmiConfig = wagmiAdapter.wagmiConfig
  const appKit = appKitLib.createAppKit({
    adapters: [wagmiAdapter],
    projectId: config.PROJECT_ID,
    networks: chains,
    metadata,
    features: { email: false },
  })

  wgConfig = {
    wagmiConfig,
    appKit,
    wgamiC,
    chains: allChainsArr,
  }

  return wgConfig
}

export const web3Libs = () => {
  return {
    appKit: import('@reown/appkit'),
    wagmiAdapter: import('@reown/appkit-adapter-wagmi'),
    wgamiCore: import('@wagmi/core'),
    wgamiChains: import('@reown/appkit/networks'),
  }
}

export type TWeb3Libs = ReturnType<typeof web3Libs>

export const tryToGetAddressWithoutPrompt = async ({
  localWeb3Libs,
}: {
  localWeb3Libs: ReturnType<typeof web3Libs>
}) => {
  const wgConfig = await getConfig(localWeb3Libs)

  const { getConnection, reconnect } = wgConfig.wgamiC
  const { wagmiConfig } = wgConfig

  await reconnect(wagmiConfig)
  return (await getConnection(wagmiConfig)).address || null
}

export const prepareForTransaction = async (
  {
    stackAlertWarning,
    localWeb3Libs,
    neededChains,
  }: {
    stackAlertWarning?: (msg: string) => void
    localWeb3Libs: ReturnType<typeof web3Libs>
    neededChains?: Chain[]
  },
  clean = false,
) => {
  const wgConfig = await getConfig(localWeb3Libs, neededChains)

  if (clean) {
    try {
      const { disconnect, reconnect } = wgConfig.wgamiC
      const { wagmiConfig } = wgConfig
      await reconnect(wagmiConfig)
      await disconnect(wagmiConfig)
    } catch {
      // do nothing
    }
  }

  const appKit = wgConfig.appKit
  const { wagmiConfig } = wgConfig
  const wgamiCoreLib = wgConfig.wgamiC

  await wgamiCoreLib.reconnect(wagmiConfig)
  let conn = await wgamiCoreLib.getConnection(wagmiConfig)

  if (conn.isConnected) {
    return {
      wgamiCore: wgamiCoreLib,
      wgConfig,
    }
  }

  if (appKit) {
    if (!conn?.isConnected) {
      const modalStateProm = new Promise((resolve) => {
        const unsub = appKit.subscribeEvents((event) => {
          const eventType = event.data.event
          if (
            eventType === 'CONNECT_SUCCESS' ||
            eventType === 'MODAL_CLOSE' ||
            eventType === 'CONNECT_ERROR'
          ) {
            resolve(event)
            unsub()
            if (eventType === 'CONNECT_ERROR') {
              void appKit.close()
            }
          }
        })
      })
      await appKit.open()
      await modalStateProm
      conn = await wgamiCoreLib.getConnection(wagmiConfig)
      if (!conn.isConnected) {
        stackAlertWarning?.('User closed connect modal.')
        return false
      }
    }
    await wgamiCoreLib.reconnect(wagmiConfig)
    return {
      wgamiCore: wgamiCoreLib,
      wgConfig,
    }
  } else {
    stackAlertWarning?.('Web3 Instance is null.')
    return false
  }
}

export const checkNetwork = async ({
  wgamiLib,
  stackAlertWarning,
  switchTo,
}: {
  wgamiLib: Awaited<ReturnType<typeof prepareForTransaction>>
  stackAlertWarning?: (msg: string) => void
  switchTo?: number
}) => {
  if (!wgamiLib) {
    return false
  }
  if (!switchTo) {
    switchTo = 137
  }

  let chainId = await wgamiLib.wgamiCore.getChainId(
    wgamiLib.wgConfig.wagmiConfig,
  )
  let newWgami: Awaited<ReturnType<typeof prepareForTransaction>> | null = null
  if (chainId !== switchTo) {
    if (
      !wgamiLib.wgConfig.wagmiConfig.chains.find(
        (chain) => chain.id === switchTo,
      )
    ) {
      const newChain = wgamiLib.wgConfig.chains.find(
        (chain) => chain.id === switchTo,
      )
      if (!newChain) {
        stackAlertWarning?.('TX uses an unknown chain')
        return false
      }
      const neededChains = [...wgamiLib.wgConfig.wagmiConfig.chains, newChain]
      newWgami = await prepareForTransaction({
        stackAlertWarning,
        localWeb3Libs: web3Libs(),
        neededChains,
      })
      if (!newWgami) {
        stackAlertWarning?.('Failed to intialize new chain')
        return false
      }
      wgamiLib = newWgami
    }

    await wgamiLib.wgamiCore.switchChain(wgamiLib.wgConfig.wagmiConfig, {
      chainId: switchTo,
    })
    chainId = await wgamiLib.wgamiCore.getChainId(wgamiLib.wgConfig.wagmiConfig)
    if (chainId !== switchTo) {
      let network = 'Polygon'
      switch (switchTo) {
        case 1:
          network = 'Ethereum'
          break
        case 56:
          network = 'Binance Smart Chain'
          break
        case 10:
          network = 'Optimism'
          break
        case 7777777:
          network = 'Zora'
          break
        case 8453:
          network = 'Base'
          break
        case 42161:
          network = 'Arbitrum'
          break
        case 100:
          network = 'xDai'
          break
        case 84532:
          network = 'Base (testnet)'
          break
        default:
          network = `ID: ${switchTo}`
          break
      }

      stackAlertWarning?.(`You need to be on ${network} network`)
      return false
    }
  }
  return newWgami || wgamiLib
}

export const framePromptForTransaction = async ({
  store,
  apiBase,
  sendData,
  stackAlertWarning,
}: {
  store: IMainStore
  apiBase: string
  sendData: {
    url: string
    castFid: number
    castHash: string
    inputText?: string
    buttonIndex?: number
    state?: string
    txHash?: string
  }
  stackAlertWarning?: (msg: string) => void
}): Promise<string | null> => {
  try {
    const req = await fetchWAuth(store, `${apiBase}/farcaster/frame-get-tx`, {
      body: JSON.stringify(sendData),
      method: 'POST',
    })

    if (!req.ok) {
      console.error('Error Getting TX: ', req.statusText)
      return null
    }

    const data = await req.json()
    let wgami = await prepareForTransaction({
      stackAlertWarning,
      localWeb3Libs: web3Libs(),
    })
    if (!wgami) {
      return null
    }
    const chainId = data.chainId.split(':')[1]
    wgami = await checkNetwork({
      wgamiLib: wgami,
      stackAlertWarning,
      switchTo: parseInt(chainId, 10),
    })
    if (!wgami) {
      return null
    }
    const tx = {
      to: data.to,
      value: data.value,
      data: data.data,
    }
    const txHash = await wgami.wgamiCore.sendTransaction(
      wgami.wgConfig.wagmiConfig,
      tx,
    )
    return txHash
  } catch (e) {
    console.error(e)
    return null
  }
}

export const signCanonChallenge = async (
  payload: Record<string, unknown>,
  wagmiConfig: Config,
  signMessage: typeof import('@wagmi/core').signMessage,
) => {
  const { default: canonicalize } = await import('canonicalize')
  const message = canonicalize(payload)
  if (typeof message !== 'string') {
    throw new TypeError('Challenge payload could not be canonicalized.')
  }

  try {
    return await signMessage(wagmiConfig, { message })
  } catch {
    return
  }
}

export const signedTypeData = async ({
  domain,
  types,
  value,
  primaryType = 'SetDispatcherWithSig',
  signTypedData,
  wagmiConfig,
}: {
  domain: TypedDataDomain
  types: TypedData
  value: Record<string, unknown>
  primaryType?: string
  signTypedData: typeof TsignTypedData
  wagmiConfig: Config
}) => {
  try {
    return await signTypedData(wagmiConfig, {
      domain,
      types,
      message: value,
      primaryType,
    })
  } catch (error) {
    console.error(error)
  }
}
