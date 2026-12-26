package app.whispmind.android

import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RoundsTest {
  private val said = Collections.synchronizedList(mutableListOf<String>())

  private fun CountDownLatch.reached() = assertTrue(await(10, TimeUnit.SECONDS))

  @Test
  fun `who asks before a round has begun shares it, and who asks later gets another`() {
    val rounds = Rounds()
    val (begun, go, over) = List(3) { CountDownLatch(1) }
    rounds.begin(done = { said += "first" }) { by ->
      begun.countDown()
      go.reached()
      said += "round $by"
    }
    begun.reached()
    // This one has begun without them, so they wait for the next: one round for both, by force as one of them wants it.
    rounds.begin(done = { said += "second" }) { by -> said += "round $by" }
    rounds.begin(true, { said += "third" }) { said += "never" }
    go.countDown()
    rounds.after { over.countDown() }
    over.reached()
    assertEquals(listOf("round false", "first", "round true", "second", "third"), said)
    val again = CountDownLatch(1)
    rounds.begin(done = again::countDown) { by -> said += "round $by" }
    again.reached()
    assertEquals("round false", said.last())
  }

  @Test
  fun `one that takes its time holds up no other thread's`() {
    val (slow, quick) = Rounds() to Rounds()
    val (go, done, late) = List(3) { CountDownLatch(1) }
    slow.begin(done = late::countDown) { go.reached() }
    quick.begin(done = done::countDown) {}
    done.reached()
    assertEquals(1L, late.count)
    go.countDown()
    late.reached()
  }
}
