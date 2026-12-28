package pinvi.print

import android.content.Context
import android.graphics.pdf.PdfDocument
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.print.PageRange
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.functions.Queues

class PinviPrintModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PinviPrint")
    AsyncFunction("printText") { title: String, text: String ->
      val activity = requireNotNull(appContext.currentActivity)
      val manager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
      manager.print(title, Itinerary(title, text), null)
      Unit
    }.runOnQueue(Queues.MAIN)
  }
}

private class Itinerary(val title: String, val text: String) : PrintDocumentAdapter() {
  private lateinit var layout: StaticLayout
  private var width = 0
  private var height = 0
  private var margin = 0
  private val starts = mutableListOf<Int>()

  override fun onLayout(old: PrintAttributes?, attrs: PrintAttributes, cancel: CancellationSignal,
                        result: LayoutResultCallback, extras: android.os.Bundle?) {
    if (cancel.isCanceled) return result.onLayoutCancelled()
    val size = attrs.mediaSize ?: PrintAttributes.MediaSize.ISO_A4
    width = size.widthMils * 72 / 1000
    height = size.heightMils * 72 / 1000
    val m = attrs.minMargins
    margin = if (m == null) 32 else maxOf(32, maxOf(m.topMils, m.bottomMils, m.leftMils, m.rightMils) * 72 / 1000)
    if (minOf(width,height) <= 2*margin+24) return result.onLayoutFailed("용지 크기를 확인하세요.")
    val paint = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply { textSize = 12f }
    layout = StaticLayout.Builder.obtain(text, 0, text.length, paint, width - 2*margin)
      .setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(4f,1f).build()
    starts.clear()
    starts.add(0)
    for (line in 1 until layout.lineCount) {
      if (layout.getLineBottom(line) - layout.getLineTop(starts.last()) > height - 2*margin) starts.add(line)
    }
    result.onLayoutFinished(PrintDocumentInfo.Builder("Pinvi.pdf")
      .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(starts.size).build(), true)
  }

  override fun onWrite(ranges: Array<out PageRange>, destination: ParcelFileDescriptor,
                       cancel: CancellationSignal, result: WriteResultCallback) {
    val written = mutableListOf<PageRange>()
    try {
      val pdf = PdfDocument()
      try {
        for ((i,line) in starts.withIndex()) {
          if (cancel.isCanceled) return result.onWriteCancelled()
          if (ranges.none { i in it.start..it.end }) continue
          val page = pdf.startPage(PdfDocument.PageInfo.Builder(width,height,i+1).create())
          val top = layout.getLineTop(line)
          val end = layout.getLineTop(starts.getOrNull(i+1) ?: layout.lineCount)
          page.canvas.translate(margin.toFloat(),(margin-top).toFloat())
          page.canvas.clipRect(0,top,layout.width,end)
          layout.draw(page.canvas)
          pdf.finishPage(page)
          written.add(PageRange(i,i))
        }
        ParcelFileDescriptor.AutoCloseOutputStream(destination).use { pdf.writeTo(it) }
      } finally { pdf.close() }
    } catch (_: Exception) {
      return result.onWriteFailed("일정을 인쇄하지 못했습니다.")
    }
    result.onWriteFinished(written.toTypedArray())
  }
}
