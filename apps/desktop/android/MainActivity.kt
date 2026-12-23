package app.whispmind.android

import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

// The app's one window. The Android build puts this file in place of the activity that `tauri android init` generates
// (apps/desktop/scripts/prepare-android-project.sh); two things are added to that one.
class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    keepClearOfBars()
    requestHomeNetwork()
  }

  // Android draws the app behind the status bar, the navigation bar and the camera cutout, and the keyboard over it.
  // The page is given the space between them. The insets used here are passed on as zero, so that the web view does
  // not make room for the same bars a second time.
  private fun keepClearOfBars() {
    val page = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(page) { view, insets ->
      val around =
        WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
      val room = insets.getInsets(around)
      view.setPadding(room.left, room.top, room.right, room.bottom)
      WindowInsetsCompat.Builder(insets).setInsets(around, Insets.NONE).build()
    }
  }

  // From Android 17 on, an app reaches devices on the local network (a Whispmind server at home) only with this
  // permission, which the person grants. It is asked for at each start until it is granted, and nothing is remembered
  // here: Android stops showing the question once it was refused twice, and takes the permission back from an app
  // that was not used for months.
  private fun requestHomeNetwork() {
    if (Build.VERSION.SDK_INT < 37) return
    val granted = checkSelfPermission(HOME_NETWORK) == PackageManager.PERMISSION_GRANTED
    if (!granted) requestPermissions(arrayOf(HOME_NETWORK), 1)
  }

  private companion object {
    const val HOME_NETWORK = "android.permission.ACCESS_LOCAL_NETWORK"
  }
}
