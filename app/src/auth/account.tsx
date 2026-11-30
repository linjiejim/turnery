import { Cloud, CloudOff, ExternalLink, LogOut, RefreshCw, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog"
import { ITEMS, itemDone } from "@/content/toc"
import { useProgress } from "@/lib/progress"
import { t } from "@/lib/i18n"
import { accountCenterUrl } from "./api"
import { closeAccountDialog, displayName, openAccountDialog, signOut, startLogin, syncNow, useAuth } from "./store"

/**
 * The optional account in the learning section's contents (Ohmwork's sidebar corner): 「登录同步进度」
 * for a guest, the name for someone signed in, nothing at all when the build has no account service.
 */
export function AccountEntry() {
  const auth = useAuth()
  if (auth.status === "disabled") return null
  const row = "flex h-(--nav-item-h) w-full items-center gap-2 rounded-md px-2 text-body transition-colors duration-(--duration-fast) hover:bg-accent [&_svg]:size-4 [&_svg]:shrink-0"
  if (auth.status === "authenticated" && auth.user)
    return (
      <button type="button" onClick={openAccountDialog} className={`${row} text-foreground`}>
        <User className="text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-left">{displayName(auth.user)}</span>
        {auth.syncState === "offline" && <CloudOff className="text-warning" aria-label={t("离线", "Offline")} />}
      </button>
    )
  return (
    <button type="button" onClick={() => void startLogin()} className={`${row} text-muted-foreground hover:text-foreground`}>
      <User />
      <span className="truncate">{t("登录同步进度", "Sign in to sync progress")}</span>
    </button>
  )
}

/** The entry and the dialog it opens, as one piece for the contents' corner. */
export function AccountCorner() {
  return (
    <>
      <AccountEntry />
      <AccountDialog />
    </>
  )
}

/** Signed in: how much is done, whether it is synced, sync now, the account center, sign out. */
export function AccountDialog() {
  const auth = useAuth()
  const { done } = useProgress()
  const user = auth.user
  if (!user) return null
  const finished = ITEMS.filter((i) => itemDone(i, done)).length
  const syncLabel =
    auth.syncState === "syncing"
      ? t("正在同步…", "Syncing…")
      : auth.syncState === "offline"
        ? t("暂时连不上，联网后自动补传", "Offline for now. Changes upload when you're back online.")
        : t("已与云端同步", "Synced")
  return (
    <Dialog open={auth.dialog === "account"} onOpenChange={(v) => !v && closeAccountDialog()}>
      <DialogContent size="sm">
        <DialogHeader title={t("账号与进度同步", "Account and progress sync")} description={t(`当前账号：${displayName(user)}`, `Signed in as ${displayName(user)}`)} />
        <DialogBody className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 rounded-lg border bg-sunken px-3.5 py-3">
            <div className="min-w-0">
              <div className="text-body font-medium tabular">{t(`已学 ${finished} / ${ITEMS.length}`, `${finished} of ${ITEMS.length} done`)}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-caption text-muted-foreground">
                {auth.syncState === "offline" ? <CloudOff className="size-3.5 text-warning" /> : <Cloud className="size-3.5 text-success" />}
                <span>{syncLabel}</span>
              </div>
            </div>
            <Button type="button" variant="secondary" size="sm" loading={auth.syncState === "syncing"} onClick={() => void syncNow()}>
              <RefreshCw />
              {t("立即同步", "Sync now")}
            </Button>
          </div>
          <p className="text-small text-muted-foreground">
            {t(
              "同步的是学完了哪些课、卡、拆解和工作台练习。小测记录和到期复习只留在这台设备上。",
              "What syncs is which lessons, cards, teardowns and workbench practices you've finished. Quiz results and reviews due stay on this device.",
            )}
          </p>
          <div className="flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3">
            <p className="min-w-0 text-caption text-muted-foreground">{t("修改密码请到账号中心。", "Change your password in the account center.")}</p>
            <Button asChild variant="ghost" size="sm">
              <a href={accountCenterUrl()} target="_blank" rel="noreferrer">
                {t("账号中心", "Account center")}
                <ExternalLink />
              </a>
            </Button>
          </div>
        </DialogBody>
        <DialogFooter className="border-t">
          <Button type="button" variant="ghost" onClick={() => void signOut()}>
            <LogOut />
            {t("退出登录", "Sign out")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
