package app.whispmind.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaceTest {
  private val home = Place("local", setOf("192.168.1.1"), setOf("fe80::1c2b"), setOf("192.168.1.0/24"), setOf("192.168.1.1"), "home.arpa")

  @Test
  fun `the same network is known again`() {
    assertTrue(home.isSameAs(home.copy()))
    // The router's own address for IPv6 comes a moment later than the rest.
    assertTrue(home.isSameAs(home.copy(names = emptySet())))
    assertTrue(home.copy(names = emptySet()).isSameAs(home))
    assertTrue(home.isSameAs(home.copy(names = setOf("fe80::1c2b", "fe80::9"))))
    assertTrue(Place("mobile").isSameAs(Place("mobile")))
    assertTrue(Place("local", names = setOf("fe80::1c2b")).isSameAs(Place("local", names = setOf("fe80::1c2b"))))
  }

  @Test
  fun `another one isn't taken for it`() {
    val others = listOf(
      home.copy(routers = setOf("192.168.1.254")), home.copy(range = setOf("192.168.0.0/24")), home.copy(resolvers = setOf("9.9.9.9")),
      home.copy(domain = "cafe.example"), home.copy(names = setOf("fe80::5d")), home.copy(kind = "vpn"), Place("mobile"),
    )
    for (other in others) {
      assertFalse(other.toString(), home.isSameAs(other))
      assertFalse(other.toString(), other.isSameAs(home))
    }
    // What says nothing about itself is no network that is known.
    assertFalse(Place("local").isSameAs(Place("local")))
    assertFalse(Place("local", names = setOf("fe80::1")).isSameAs(Place("local")))
  }

  @Test
  fun `what the devices of a network share of their addresses`() {
    val address = byteArrayOf(192.toByte(), 168.toByte(), 77, 201.toByte())
    assertEquals(
      listOf("192.168.77.0/24", "192.168.64.0/20", "0.0.0.0/0", "192.168.77.201/32"),
      listOf(24, 20, 0, 32).map { rangeOf(address, it) },
    )
  }
}
