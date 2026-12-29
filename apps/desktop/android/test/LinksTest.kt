package app.whispmind.android

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LinksTest {
  @Test
  fun `websites and mail addresses are opened`() {
    for (address in listOf(
      "https://pool.example/hours?day=6#winter", "http://192.168.1.30:8080/", "HTTPS://pool.example/", "https://p.example/a|b%20c", "https://[2001:db8::1]/",
      "mailto:pool@example.org", "mailto:pool@example.org?subject=Hours%20in%20winter",
    )) assertTrue(address, leadsOut(address))
  }

  @Test
  fun `nothing else is, however it is written`() {
    for (address in listOf(
      "", " ", "pool.example", "//pool.example/", "https:", "https://", "https:///path", "https:pool.example", "https://\\pool.example",
      "intent://pool.example/#Intent;scheme=https;end", "intent:#Intent;component=other.app/.Main;end", "file:///sdcard/list.txt", "content://contacts/people/1",
      "javascript:alert(1)", "data:text/html,hello", "market://details?id=x", "tel:123", "sms:123", "about:blank", "android-app://other.app/", "mailto:",
      " https://pool.example/", "https://pool.example/ ", "\nhttps://pool.example/", "https://pool.example/\nintent:", "java\nscript:https://pool.example/",
      "xhttps://pool.example/", "file:https://pool.example/", "https://pool.example/" + "a".repeat(100_000),
    )) assertFalse(address.take(60), leadsOut(address))
  }
}
