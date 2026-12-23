import * as React from "react"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { turnery } from "./bridge"

/** On the website: signing in with a provider leaves the page, which comes back signed in with the project as it was. */
export function useSignIn() {
  const [leaving, setLeaving] = React.useState(false)
  // Back without signing in: browsers may bring this page back as it was left, still waiting.
  React.useEffect(() => {
    const back = () => setLeaving(false)
    window.addEventListener("pageshow", back)
    return () => window.removeEventListener("pageshow", back)
  }, [])
  const signIn = async (preset: string) => {
    setLeaving(true)
    try {
      await turnery.signIn?.(preset)
    } catch {
      setLeaving(false)
      notify.error(t("没能打开 OpenRouter 的登录页", "Couldn’t open OpenRouter’s sign-in page"))
    }
  }
  return { leaving, signIn }
}
