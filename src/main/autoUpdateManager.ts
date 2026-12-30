/*
 * Copyright (c) 2026 GPROPHET LIMITED
 * SPDX-License-Identifier: BUSL-1.1
 * Change Date: 2030-08-01
 */

import { app } from 'electron'
import electronUpdater from 'electron-updater'
import type { ProgressInfo, UpdateDownloadedEvent, UpdateInfo } from 'electron-updater'

import type { AppLanguage } from '../shared/i18n'
import type { AppUpdateInfo } from '../shared/types'
import { checkForAppUpdate, DOWNLOAD_PAGE_URL } from './appUpdate'
import { mainT } from './i18n'
import {
  isRetryableUpdateDownloadError,
  normalizeActiveDownloadProgress,
  normalizeReleaseNotes,
  resolveStoreDestination,
  supportsAutomaticUpdate
} from './updatePolicy'

const INITIAL_CHECK_DELAY_MS = 30_000
const AUTOMATIC_CHECK_INTERVAL_MS = 12 * 60 * 60 * 1_000
const DOWNLOAD_RETRY_DELAYS_MS = [1_500, 4_000]
const { autoUpdater } = electronUpdater

function wait(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs))
}

interface AutoUpdateManagerOptions {
  getLanguage: () => AppLanguage
  onStatus: (status: AppUpdateInfo) => void
  beforeInstall: () => void
  log: (message: string, error?: unknown) => void
}

function getReleaseDetails(info: UpdateInfo): Pick<AppUpdateInfo, 'latestVersion' | 'releaseNotes' | 'updatedAt'> {
  return {
    latestVersion: info.version,
    releaseNotes: normalizeReleaseNotes(info.releaseNotes),
    updatedAt: typeof info.releaseDate === 'string' && info.releaseDate.trim() ? info.releaseDate.trim() : undefined
  }
}

export class AutoUpdateManager {
  private readonly store = resolveStoreDestination(process.platform, process.windowsStore === true, process.mas === true)
  private readonly storeManaged = this.store !== null
  private readonly storeUrl = this.store?.url ?? DOWNLOAD_PAGE_URL
  private readonly supported = supportsAutomaticUpdate(app.isPackaged, process.platform, this.storeManaged)
  private state: AppUpdateInfo
  private checkPromise: Promise<AppUpdateInfo> | null = null
  private downloadPromise: Promise<AppUpdateInfo> | null = null
  private managedDownloadActive = false
  private initialCheckTimer: ReturnType<typeof setTimeout> | null = null
  private intervalTimer: ReturnType<typeof setInterval> | null = null

  constructor(private readonly options: AutoUpdateManagerOptions) {
    this.state = {
      storeManaged: this.storeManaged,
      storeKind: this.store?.kind,
      currentVersion: app.getVersion(),
      updateAvailable: false,
      status: 'idle',
      automaticUpdateSupported: this.supported,
      downloadPageUrl: this.storeUrl,
      message: mainT(
        this.store?.kind === 'mac'
          ? 'main.update.macStoreManaged'
          : this.storeManaged
            ? 'main.update.storeManaged'
            : this.supported
              ? 'main.update.ready'
              : 'main.update.manualOnly',
        options.getLanguage()
      )
    }

    if (!this.supported) return

    // The cached installer and blockmap can get out of sync after an elevated
    // unsigned NSIS install. Always downloading the complete installer avoids
    // reaching 100% with a reconstructed file that then fails its checksum.
    autoUpdater.autoDownload = false
    autoUpdater.disableDifferentialDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.autoRunAppAfterInstall = true
    autoUpdater.allowPrerelease = false
    autoUpdater.allowDowngrade = false
    autoUpdater.disableWebInstaller = true
    autoUpdater.fullChangelog = false
    autoUpdater.logger = {
      info: (message) => options.log(`[auto-update] ${String(message)}`),
      warn: (message) => options.log(`[auto-update] warning: ${String(message)}`),
      error: (message) => options.log(`[auto-update] error: ${String(message)}`),
      debug: (message) => options.log(`[auto-update] debug: ${String(message)}`)
    }

    autoUpdater.on('checking-for-update', () => {
      this.publish({
        ...this.state,
        status: 'checking',
        message: mainT('main.update.checking', this.options.getLanguage())
      })
    })
    autoUpdater.on('update-available', (info) => {
      this.publish({
        ...this.baseState(),
        ...getReleaseDetails(info),
        updateAvailable: true,
        status: 'available',
        message: mainT('main.update.available', this.options.getLanguage(), { version: info.version })
      })
      void this.downloadUpdate()
    })
    autoUpdater.on('update-not-available', (info) => {
      this.publish({
        ...this.baseState(),
        ...getReleaseDetails(info),
        updateAvailable: false,
        status: 'latest',
        message: mainT('main.update.latest', this.options.getLanguage(), { version: app.getVersion() })
      })
    })
    autoUpdater.on('download-progress', (progress) => this.handleDownloadProgress(progress))
    autoUpdater.on('update-downloaded', (info) => this.handleUpdateDownloaded(info))
    autoUpdater.on('update-cancelled', (info) => {
      this.publish({
        ...this.baseState(),
        ...getReleaseDetails(info),
        updateAvailable: true,
        status: 'available',
        message: mainT('main.update.downloadCancelled', this.options.getLanguage())
      })
    })
    autoUpdater.on('error', (error) => {
      if (this.managedDownloadActive) {
        this.options.log('[auto-update] managed download attempt emitted an error.', error)
        return
      }
      this.handleError(error)
    })
  }

  getState(): AppUpdateInfo {
    return { ...this.state }
  }

  scheduleAutomaticChecks(): void {
    if (!this.supported || this.initialCheckTimer || this.intervalTimer) return

    this.initialCheckTimer = setTimeout(() => {
      this.initialCheckTimer = null
      void this.checkForUpdates()
      this.intervalTimer = setInterval(() => void this.checkForUpdates(), AUTOMATIC_CHECK_INTERVAL_MS)
      this.intervalTimer.unref?.()
    }, INITIAL_CHECK_DELAY_MS)
    this.initialCheckTimer.unref?.()
  }

  async checkForUpdates(): Promise<AppUpdateInfo> {
    if (this.storeManaged) {
      this.publish({ ...this.state, status: 'unsupported', updateAvailable: false,
        message: mainT(this.store?.kind === 'mac' ? 'main.update.macStoreManaged' : 'main.update.storeManaged', this.options.getLanguage()) })
      return this.getState()
    }
    if (!this.supported) {
      const fallback = await checkForAppUpdate(app.getVersion(), this.options.getLanguage())
      this.publish(fallback)
      return this.getState()
    }
    if (this.state.status === 'downloading' || this.state.status === 'downloaded') return this.getState()
    if (this.checkPromise) return this.checkPromise

    this.checkPromise = (async () => {
      this.publish({
        ...this.state,
        status: 'checking',
        message: mainT('main.update.checking', this.options.getLanguage())
      })
      try {
        await autoUpdater.checkForUpdates()
      } catch (error) {
        if (this.state.status !== 'error') this.handleError(error)
      }
      return this.getState()
    })().finally(() => {
      this.checkPromise = null
    })

    return this.checkPromise
  }

  async downloadUpdate(): Promise<AppUpdateInfo> {
    if (!this.supported || !this.state.updateAvailable) return this.getState()
    if (this.state.status === 'downloaded') return this.getState()
    if (this.downloadPromise) return this.downloadPromise

    this.downloadPromise = (async () => {
      this.managedDownloadActive = true
      this.publish({
        ...this.state,
        status: 'downloading',
        downloadProgress: 0,
        transferredBytes: 0,
        message: mainT('main.update.downloading', this.options.getLanguage(), { progress: 0 })
      })
      const maximumAttempts = DOWNLOAD_RETRY_DELAYS_MS.length + 1
      for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
        try {
          await autoUpdater.downloadUpdate()
          break
        } catch (error) {
          const shouldRetry = attempt < maximumAttempts && isRetryableUpdateDownloadError(error)
          this.options.log(`[auto-update] download attempt ${attempt}/${maximumAttempts} failed${shouldRetry ? '; retrying' : ''}.`, error)
          if (!shouldRetry) {
            this.handleError(error)
            break
          }

          this.publish({
            ...this.state,
            status: 'downloading',
            downloadProgress: 0,
            transferredBytes: 0,
            message: mainT('main.update.downloading', this.options.getLanguage(), { progress: 0 })
          })
          await wait(DOWNLOAD_RETRY_DELAYS_MS[attempt - 1])
        }
      }
      return this.getState()
    })().finally(() => {
      this.managedDownloadActive = false
      this.downloadPromise = null
    })

    return this.downloadPromise
  }

  installUpdate(): boolean {
    if (!this.supported || this.state.status !== 'downloaded') return false
    this.options.beforeInstall()
    setImmediate(() => autoUpdater.quitAndInstall(true, true))
    return true
  }

  private baseState(): AppUpdateInfo {
    return {
      storeManaged: this.storeManaged,
      storeKind: this.store?.kind,
      currentVersion: app.getVersion(),
      updateAvailable: false,
      automaticUpdateSupported: this.supported,
      downloadPageUrl: this.storeUrl,
      status: 'idle',
      message: ''
    }
  }

  private publish(status: AppUpdateInfo): void {
    this.state = status
    this.options.onStatus(this.getState())
  }

  private handleDownloadProgress(progress: ProgressInfo): void {
    const normalizedProgress = normalizeActiveDownloadProgress(progress.percent)
    this.publish({
      ...this.state,
      updateAvailable: true,
      status: 'downloading',
      downloadProgress: normalizedProgress,
      transferredBytes: progress.transferred,
      totalBytes: progress.total,
      message: mainT('main.update.downloading', this.options.getLanguage(), { progress: normalizedProgress })
    })
  }

  private handleUpdateDownloaded(info: UpdateDownloadedEvent): void {
    this.publish({
      ...this.baseState(),
      ...getReleaseDetails(info),
      updateAvailable: true,
      status: 'downloaded',
      downloadProgress: 100,
      message: mainT('main.update.downloaded', this.options.getLanguage(), { version: info.version })
    })
  }

  private handleError(error: unknown): void {
    this.options.log('Automatic update operation failed.', error)
    this.publish({
      ...this.state,
      status: 'error',
      message: mainT('main.update.error', this.options.getLanguage())
    })
  }
}
