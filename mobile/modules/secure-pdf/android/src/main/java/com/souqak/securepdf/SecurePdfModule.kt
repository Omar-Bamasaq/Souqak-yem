package com.souqak.securepdf

import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import kotlin.math.max
import kotlin.math.min

class SecurePdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SouqakSecurePdf")

    AsyncFunction("renderPage") { encoded: String, pageIndex: Int ->
      require(encoded.length <= 7 * 1024 * 1024)
      val bytes = Base64.decode(encoded, Base64.NO_WRAP)
      require(bytes.size in 5..(5 * 1024 * 1024) && bytes.copyOfRange(0, 5).contentEquals("%PDF-".toByteArray()))
      val context = requireNotNull(appContext.reactContext)
      val temporary = File.createTempFile("secure-receipt-", ".pdf", context.cacheDir)
      try {
        temporary.writeBytes(bytes)
        val descriptor = ParcelFileDescriptor.open(temporary, ParcelFileDescriptor.MODE_READ_ONLY)
        val renderer = try {
          PdfRenderer(descriptor)
        } catch (failure: Exception) {
          descriptor.close()
          throw failure
        }
        renderer.use { pdf ->
          require(pageIndex in 0 until pdf.pageCount)
          pdf.openPage(pageIndex).use { page ->
            val scale = min(2.0, 1200.0 / max(page.width, page.height))
            val bitmap = Bitmap.createBitmap(max(1, (page.width * scale).toInt()), max(1, (page.height * scale).toInt()), Bitmap.Config.ARGB_8888)
            try {
              bitmap.eraseColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              val output = ByteArrayOutputStream()
              check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, output))
              mapOf<String, Any>("image" to Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP), "pages" to pdf.pageCount)
            } finally {
              bitmap.recycle()
            }
          }
        }
      } finally {
        temporary.delete()
      }
    }
  }
}
