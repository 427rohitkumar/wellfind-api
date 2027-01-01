export interface AppVersionConfig {
  latestVersion: string
  minVersion: string
  playStoreUrl: string
  message: string
}

const DEFAULT_PACKAGE = 'com.wellfind.academic'

export function getAppVersionConfig(): AppVersionConfig {
  const pkg = process.env.APP_ANDROID_PACKAGE?.trim() || DEFAULT_PACKAGE
  const latestVersion = process.env.APP_LATEST_VERSION?.trim() || '1.0.0'
  const minVersion = process.env.APP_MIN_VERSION?.trim() || '1.0.0'
  const playStoreUrl =
    process.env.APP_PLAY_STORE_URL?.trim() ||
    `https://play.google.com/store/apps/details?id=${pkg}`
  const message =
    process.env.APP_UPDATE_MESSAGE?.trim() ||
    'A newer version of Wellfind Academic is available with improvements and bug fixes.'

  return {
    latestVersion,
    minVersion,
    playStoreUrl,
    message,
  }
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With',
    },
  })
}

export async function GET(): Promise<Response> {
  const config = getAppVersionConfig()
  return Response.json(config, {
    status: 200,
    headers: {
      'Cache-Control': 'public, max-age=300',
    },
  })
}
