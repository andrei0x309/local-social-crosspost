interface ConfigFields {
    API_BASE?: string,
    POLY_RPC?: string,
    BASE_URL?: string,
    PROJECT_ID?: string,

}

class Config {
    API_BASE: string = import.meta.env.VITE_API_BASE || ''
    POLY_RPC: string = 'https://polygon-rpc.com'
    BASE_URL: string = 'https://crosspost.pages.dev'
    PROJECT_ID: string = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID || ''

    setConfig (config: ConfigFields): void {
        if (config.BASE_URL) this.BASE_URL = config.BASE_URL
        if (config.API_BASE) this.API_BASE = config.API_BASE
        if (config.POLY_RPC) this.POLY_RPC = config.POLY_RPC
        if (config.PROJECT_ID) this.PROJECT_ID = config.PROJECT_ID
    }

}

export const config = new Config()
