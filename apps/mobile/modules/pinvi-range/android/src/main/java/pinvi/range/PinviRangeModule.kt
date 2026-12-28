package pinvi.range

import androidx.core.util.Pair
import androidx.fragment.app.FragmentActivity
import com.google.android.material.datepicker.MaterialDatePicker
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
      // Resolve once, including Back, cancel and dismiss without confirmation.
      var result: List<Double>? = null
      picker.addOnPositiveButtonClickListener { dates ->
        result = listOf(dates.first.toDouble(), dates.second.toDouble())
      }
      picker.addOnDismissListener { promise.resolve(result) }
      picker.showNow(manager, TAG)
    }.runOnQueue(Queues.MAIN)
  }

  private companion object {
    const val TAG = "pinvi.range.TripPeriod"
  }
}
