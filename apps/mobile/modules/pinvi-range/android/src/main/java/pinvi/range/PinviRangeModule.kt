package pinvi.range

import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.util.Pair
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.widget.doAfterTextChanged
import androidx.fragment.app.FragmentActivity
import com.google.android.material.button.MaterialButton
import com.google.android.material.datepicker.MaterialDatePicker
import com.google.android.material.R as MaterialR
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PinviRangeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PinviRange")

    AsyncFunction("pick") { start: Double?, end: Double?, promise: Promise ->
      val activity = appContext.currentActivity as? FragmentActivity
      val manager = activity?.supportFragmentManager
      if (manager == null || manager.isDestroyed || manager.isStateSaved) {
        promise.reject("ERR_RANGE_ACTIVITY", "No active screen", null)
        return@AsyncFunction
      }
      if (manager.findFragmentByTag(TAG) != null) {
        promise.resolve(null)
        return@AsyncFunction
      }

      val builder = MaterialDatePicker.Builder.dateRangePicker()
        .setTheme(R.style.PinviRangeTheme)
        .setTitleText("여행 기간")
        .setPositiveButtonText("확인")
        .setNegativeButtonText("취소")
      if (start != null && end != null && start <= end) {
        builder.setSelection(Pair(start.toLong(), end.toLong()))
      }

      val picker = builder.build()
      // 뒤로 가기나 취소로 닫을 때도 한 번만 결과를 전달한다.
      var result: List<Double>? = null
      picker.addOnPositiveButtonClickListener { dates ->
        result = listOf(dates.first.toDouble(), dates.second.toDouble())
      }
      picker.addOnDismissListener { promise.resolve(result) }
      picker.showNow(manager, TAG)
      addConfirmBar(picker)
    }.runOnQueue(Queues.MAIN)
  }

  /**
   * 위쪽의 작은 "확인" 대신 아래에 고른 박수를 적은 단추를 둔다.
   * 창의 구조가 바뀌어 자리를 찾지 못하면 원래 단추를 그대로 쓴다.
   */
  private fun addConfirmBar(picker: MaterialDatePicker<Pair<Long, Long>>) {
    val root = picker.view as? LinearLayout ?: return
    val confirm = root.findViewById<View>(MaterialR.id.confirm_button) ?: return
    val calendar = root.findViewById<View>(MaterialR.id.mtrl_calendar_frame) ?: return
    val selection = root.findViewById<TextView>(MaterialR.id.mtrl_picker_header_selection_text) ?: return

    val margin = (16 * root.resources.displayMetrics.density).toInt()
    val button = MaterialButton(root.context).apply {
      minimumHeight = (56 * resources.displayMetrics.density).toInt()
      setOnClickListener { confirm.performClick() }
    }
    fun update() {
      val dates = picker.selection
      val start = dates?.first
      val end = dates?.second
      button.isEnabled = start != null && end != null
      button.text = if (start == null || end == null) "시작일과 종료일을 골라 주세요" else {
        val nights = (end - start) / DAY_MS
        if (nights == 0L) "당일 여행으로 정하기" else "${nights}박 ${nights + 1}일로 정하기"
      }
    }

    val bar = FrameLayout(root.context).apply {
      addView(button, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      setPadding(margin, margin / 2, margin, margin)
    }
    ViewCompat.setOnApplyWindowInsetsListener(bar) { view, insets ->
      val bottom = insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom
      view.setPadding(margin, margin / 2, margin, margin + bottom)
      insets
    }
    calendar.layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
    root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    ViewCompat.requestApplyInsets(bar)
    confirm.visibility = View.INVISIBLE
    // 날짜를 고르면 머리글 글자가 함께 바뀐다.
    selection.doAfterTextChanged { update() }
    update()
  }

  private companion object {
    const val DAY_MS = 86_400_000L
    const val TAG = "pinvi.range.TripPeriod"
  }
}
