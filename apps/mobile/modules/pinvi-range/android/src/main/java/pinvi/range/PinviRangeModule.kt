package pinvi.range

import android.view.View
import android.view.ViewGroup
import android.view.ViewTreeObserver
import android.widget.FrameLayout
import android.widget.LinearLayout
import androidx.core.util.Pair
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.fragment.app.FragmentActivity
import androidx.fragment.app.FragmentManager
import com.google.android.material.button.MaterialButton
import com.google.android.material.datepicker.MaterialDatePicker
import com.google.android.material.timepicker.MaterialTimePicker
import com.google.android.material.timepicker.TimeFormat
import com.google.android.material.R as MaterialR
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PinviRangeModule : Module() {
  private var hold: HoldSensor? = null

  override fun definition() = ModuleDefinition {
    Name("PinviRange")

    // 듣는 곳이 있는 동안만 센서를 켠다.
    Events(HOLD)
    OnStartObserving(HOLD) {
      hold?.stop()
      hold = appContext.reactContext?.let { context ->
        HoldSensor(context) { matrix, accuracy ->
          sendEvent(HOLD, mapOf("matrix" to matrix, "turned" to displayTurn(), "accuracy" to accuracy))
        }.also { it.start() }
      }
    }
    OnStopObserving(HOLD) { stopHold() }
    OnDestroy { stopHold() }

    AsyncFunction("pick") { start: Double?, end: Double?, promise: Promise ->
      val manager = freeManager(promise) ?: return@AsyncFunction
      val builder = MaterialDatePicker.Builder.dateRangePicker()
        .setTheme(R.style.PinviRangeTheme)
        .setTitleText("여행 기간")
        // 전체 화면의 취소는 X 단추라 글자를 넣으면 옆에 점처럼 잘려 보인다.
        .setPositiveButtonText("확인")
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

    AsyncFunction("pickDay") { title: String, day: Double?, promise: Promise ->
      val manager = freeManager(promise) ?: return@AsyncFunction
      val picker = MaterialDatePicker.Builder.datePicker()
        .setTheme(R.style.PinviDayTheme)
        .setTitleText(title)
        .setPositiveButtonText("확인")
        .setNegativeButtonText("취소")
        .setSelection((day ?: MaterialDatePicker.todayInUtcMilliseconds().toDouble()).toLong())
        .build()
      var result: Double? = null
      picker.addOnPositiveButtonClickListener { result = it.toDouble() }
      picker.addOnDismissListener { promise.resolve(result) }
      picker.showNow(manager, TAG)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("pickTime") { title: String, hour: Int, minute: Int, promise: Promise ->
      val manager = freeManager(promise) ?: return@AsyncFunction
      val picker = MaterialTimePicker.Builder()
        .setTheme(R.style.PinviTimeTheme)
        .setTimeFormat(TimeFormat.CLOCK_24H)
        .setTitleText(title)
        .setPositiveButtonText("확인")
        .setNegativeButtonText("취소")
        .setHour(hour)
        .setMinute(minute)
        .build()
      var result: List<Int>? = null
      picker.addOnPositiveButtonClickListener { result = listOf(picker.hour, picker.minute) }
      picker.addOnDismissListener { promise.resolve(result) }
      picker.showNow(manager, TAG)
    }.runOnQueue(Queues.MAIN)
  }

  private fun stopHold() {
    hold?.stop()
    hold = null
  }

  /** 화면이 기기의 처음 방향에서 시계 반대 방향으로 돌아간 각도(0·90·180·270). */
  private fun displayTurn() = (appContext.currentActivity?.window?.decorView?.display?.rotation ?: 0) * 90

  /** 창을 띄울 수 없거나 이미 떠 있으면 약속을 끝내고 null을 돌려준다. */
  private fun freeManager(promise: Promise): FragmentManager? {
    val manager = (appContext.currentActivity as? FragmentActivity)?.supportFragmentManager
    if (manager == null || manager.isDestroyed || manager.isStateSaved) {
      promise.reject("ERR_RANGE_ACTIVITY", "No active screen", null)
      return null
    }
    // 방금 닫은 창은 제거가 대기열에 남아 있을 수 있다. 끝내지 않으면 이어서 여는 창이 막힌다.
    manager.executePendingTransactions()
    if (manager.findFragmentByTag(TAG) != null) {
      promise.resolve(null)
      return null
    }
    return manager
  }

  /**
   * 위쪽의 작은 "확인" 대신 아래에 고른 박수를 적은 단추를 둔다.
   * 창의 구조가 바뀌어 자리를 찾지 못하면 원래 단추를 그대로 쓴다.
   */
  private fun addConfirmBar(picker: MaterialDatePicker<Pair<Long, Long>>) {
    val root = picker.view as? LinearLayout ?: return
    val confirm = root.findViewById<View>(MaterialR.id.confirm_button) ?: return
    val calendar = root.findViewById<View>(MaterialR.id.mtrl_calendar_frame) ?: return

    val margin = (16 * root.resources.displayMetrics.density).toInt()
    val button = MaterialButton(root.context).apply {
      minimumHeight = (56 * resources.displayMetrics.density).toInt()
      setOnClickListener { if (confirm.isEnabled) confirm.performClick() }
    }
    fun update() {
      val dates = picker.selection
      val start = dates?.first
      val end = dates?.second
      // 글자 입력이 틀리면 이전 날짜가 남으므로 원래 단추가 켜졌는지를 함께 본다.
      val ready = confirm.isEnabled && start != null && end != null
      if (button.isEnabled != ready) button.isEnabled = ready
      val text = if (!ready || start == null || end == null) "시작일과 종료일을 골라 주세요" else {
        val nights = (end - start) / DAY_MS
        if (nights == 0L) "당일 여행으로 정하기" else "${nights}박 ${nights + 1}일로 정하기"
      }
      if (button.text.toString() != text) button.text = text
    }

    val bar = FrameLayout(root.context).apply {
      addView(button, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
      setPadding(margin, margin / 2, margin, margin)
    }
    ViewCompat.setOnApplyWindowInsetsListener(bar) { view, insets ->
      val bottom = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()).bottom
      view.setPadding(margin, margin / 2, margin, margin + bottom)
      insets
    }
    calendar.layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
    root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))
    ViewCompat.requestApplyInsets(bar)
    confirm.visibility = View.INVISIBLE
    // 원래 단추는 머리글보다 늦게 켜지고 꺼지므로 그리기 직전에 맞춘다.
    val sync = ViewTreeObserver.OnPreDrawListener {
      update()
      true
    }
    root.viewTreeObserver.addOnPreDrawListener(sync)
    update()
  }

  private companion object {
    const val HOLD = "onHold"
    const val DAY_MS = 86_400_000L
    const val TAG = "pinvi.range.TripPeriod"
  }
}
