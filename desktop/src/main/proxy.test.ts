import assert from "node:assert/strict"
import { test } from "node:test"
import { bypassOf, noProxyEntry, proxyEnv, proxyUrlOf, type SystemProxy } from "./proxy.ts"

const shell = { https_proxy: "http://127.0.0.1:7890", HTTPS_PROXY: "http://127.0.0.1:7890", no_proxy: "localhost,127.0.0.1", http_proxy: "" }
const system = (proxy: string | null, bypass: string[] = []) => async (): Promise<SystemProxy> => ({ proxy, bypass })
const unasked = async (): Promise<SystemProxy> => assert.fail("the system proxy was asked for")

test("an app started from a terminal keeps that terminal's proxy as it is, without asking the system", async () => {
  assert.deepEqual(await proxyEnv({ HTTPS_PROXY: "http://10.0.0.1:3128" }, shell, unasked), { env: {}, from: "own" })
})

test("an app opened from the Finder gives the agent the login shell's proxy variables, as a terminal would", async () => {
  assert.deepEqual(await proxyEnv({ PATH: "/usr/bin" }, shell, unasked), {
    env: { https_proxy: "http://127.0.0.1:7890", HTTPS_PROXY: "http://127.0.0.1:7890", no_proxy: "localhost,127.0.0.1" },
    from: "shell",
  })
  // Only exceptions to a proxy are no proxy.
  assert.equal((await proxyEnv({ NO_PROXY: "localhost" }, { no_proxy: "x" }, system(null))).from, null)
})

test("with no proxy in the shell, the system proxy, and what bypasses it: this computer, the system's list, the person's own", async () => {
  const url = "http://127.0.0.1:7890"
  assert.deepEqual(await proxyEnv({}, {}, system("PROXY 127.0.0.1:7890; DIRECT", ["192.168.0.0/16", ".local", "localhost"])), {
    env: { HTTPS_PROXY: url, https_proxy: url, HTTP_PROXY: url, http_proxy: url, NO_PROXY: "localhost,127.0.0.1,::1,192.168.0.0/16,.local", no_proxy: "localhost,127.0.0.1,::1,192.168.0.0/16,.local" },
    from: "system",
  })
  assert.equal((await proxyEnv({ no_proxy: ".corp, intranet" }, {}, system("PROXY 127.0.0.1:7890"))).env.NO_PROXY, ".corp,intranet,localhost,127.0.0.1,::1")
  // Opened from the Finder, the person's exceptions are in their shell, even with no proxy there.
  assert.equal((await proxyEnv({}, { no_proxy: ".corp" }, system("PROXY 127.0.0.1:7890"))).env.NO_PROXY, ".corp,localhost,127.0.0.1,::1")
  assert.deepEqual((await proxyEnv({}, {}, system("SOCKS5 127.0.0.1:7891"))).env, { ALL_PROXY: "socks5h://127.0.0.1:7891", all_proxy: "socks5h://127.0.0.1:7891", NO_PROXY: "localhost,127.0.0.1,::1", no_proxy: "localhost,127.0.0.1,::1" })
  assert.deepEqual(await proxyEnv({}, {}, system("DIRECT", [".local"])), { env: {}, from: null })
  assert.deepEqual(await proxyEnv({}, {}, system(null)), { env: {}, from: null })
})

test("reads Chromium's answer for a URL: the first usable entry, nothing when it goes direct first", () => {
  assert.deepEqual(proxyUrlOf("PROXY 127.0.0.1:7890"), { url: "http://127.0.0.1:7890", socks: false })
  assert.deepEqual(proxyUrlOf("HTTPS proxy.example:443;DIRECT"), { url: "https://proxy.example:443", socks: false })
  assert.deepEqual(proxyUrlOf("SOCKS 127.0.0.1:1080; PROXY 127.0.0.1:7890"), { url: "http://127.0.0.1:7890", socks: false })
  assert.equal(proxyUrlOf("DIRECT; PROXY 127.0.0.1:7890"), null)
  assert.equal(proxyUrlOf(""), null)
})

test("macOS's bypass list as NO_PROXY entries, the ones it can't express left out", () => {
  // As `scutil --proxy` printed it on a Mac with Clash's system proxy (2026-12-17), shortened.
  const scutil = `<dictionary> {
  ExceptionsList : <array> {
    0 : *zhihu.com
    1 : 100ime-iat-api.xfyun.cn
    2 : localhost
    3 : *.local
    4 : 127.*
    5 : 10.*
    6 : 172.16.*
    7 : 172.2*
    8 : 192.168.*
    9 : 192.168.1.0/24
    10 : 169.254/16
  }
  ExcludeSimpleHostnames : 0
  HTTPSEnable : 1
  HTTPSProxy : 127.0.0.1
}`
  assert.deepEqual(bypassOf(scutil), ["zhihu.com", "100ime-iat-api.xfyun.cn", "localhost", ".local", "127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/16", "192.168.0.0/16", "192.168.1.0/24", "169.254.0.0/16"])
  assert.deepEqual(bypassOf("<dictionary> {\n  HTTPSEnable : 0\n}"), [])
  assert.equal(noProxyEntry("*"), null)
  assert.equal(noProxyEntry("10.1.2.*"), "10.1.2.0/24")
})
