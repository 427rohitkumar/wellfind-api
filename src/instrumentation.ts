export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { initLiveLogCapture } = await import('@/lib/liveLogBuffer')
    initLiveLogCapture()

    const { initAutoBackupScheduler } = await import('@/lib/dbBackupService')
    initAutoBackupScheduler()
  }
}
