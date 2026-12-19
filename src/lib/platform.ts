import { exchangeIdentity, forgetAccount, readAccount } from './accounts'

interface CrazyGamesSdk {
  init(): Promise<void>
  user: {
    isUserAccountAvailable: boolean
    getUser(): Promise<{ username: string } | null>
    getUserToken(): Promise<string>
    showAuthPrompt(): Promise<unknown>
    showAccountLinkPrompt(): Promise<{ response: 'yes' | 'no' }>
    addAuthListener(listener: () => void): void
    removeAuthListener(listener: () => void): void
  }
  game: {
    inviteLink(params: Record<string, string>): Promise<string>
    getInviteParam(name: string): Promise<string | null>
    gameplayStart(): void
    gameplayStop(): void
    isInstantMultiplayer?: boolean
    settings?: { muteAudio?: boolean }
    addSettingsChangeListener(listener: (settings:{muteAudio?:boolean}) => void): void
    removeSettingsChangeListener(listener: (settings:{muteAudio?:boolean}) => void): void
    updateRoom(room:{roomId:string,isJoinable:boolean,inviteParams:{roomId:string}}): void
    leftRoom(): void
    addJoinRoomListener(listener:(params:{roomId?:string})=>void):void
    removeJoinRoomListener(listener:(params:{roomId?:string})=>void):void
  }
}
declare global { interface Window { CrazyGames?: { SDK: CrazyGamesSdk } } }
export const isCrazyGames = ['crazygames','crazygames-basic'].includes(import.meta.env.VITE_PLATFORM)
let initialization: Promise<CrazyGamesSdk | null> | undefined
export function initializePlatform(): Promise<CrazyGamesSdk | null> {
  if (!isCrazyGames) return Promise.resolve(null)
  initialization ??= (async () => {
    if (!window.CrazyGames && location.hostname==='127.0.0.1') return null
    if (!window.CrazyGames) {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script')
        script.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
        script.onload = () => resolve()
        script.onerror = () => reject(new Error('CrazyGames SDK could not load.'))
        document.head.append(script)
      })
    }
    const sdk = window.CrazyGames?.SDK
    if (!sdk) throw new Error('CrazyGames SDK is unavailable.')
    await sdk.init()
    return sdk
  })()
  return initialization
}
export async function crazyGamesAccount() {
  const sdk = await initializePlatform()
  if (!sdk) return null
  if (import.meta.env.VITE_CRAZYGAMES_ACCOUNTS !== 'true' || !sdk.user.isUserAccountAvailable || !await sdk.user.getUser()) {
    const saved = readAccount()
    if (saved && saved.provider !== 'guest') forgetAccount()
    return null
  }
  return exchangeIdentity('crazygames', await sdk.user.getUserToken())
}
export async function inviteLink(code: string) {
  const sdk = await initializePlatform()
  if(sdk)return sdk.game.inviteLink({roomId:code})
  if(isCrazyGames)return new URL('?roomId='+code,location.href).href
  return `${location.origin}${import.meta.env.BASE_URL}#room=${code}`
}
export async function approvePlatformLink() {
  const sdk = await initializePlatform()
  if (!sdk) return true
  if (import.meta.env.VITE_CRAZYGAMES_ACCOUNTS !== 'true' || !sdk.user.isUserAccountAvailable || !await sdk.user.getUser()) {
    throw new Error('Sign in with CrazyGames before linking platforms.')
  }
  return (await sdk.user.showAccountLinkPrompt()).response === 'yes'
}
