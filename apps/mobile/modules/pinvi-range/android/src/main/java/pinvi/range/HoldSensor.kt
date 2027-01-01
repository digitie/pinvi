package pinvi.range

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager

/** 기기를 든 자세를 회전 행렬로 알린다. 방위 계산은 웹과 같은 식을 쓰도록 JS에서 한다. */
internal class HoldSensor(
  context: Context,
  private val send: (matrix: List<Double>, accuracy: Int) -> Unit,
) : SensorEventListener {
  private val manager = context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
  private val matrix = FloatArray(9)
  private var accuracy = SensorManager.SENSOR_STATUS_ACCURACY_HIGH

  fun start() {
    val manager = manager ?: return
    val pose = manager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
      ?: manager.getDefaultSensor(Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR)
      ?: return
    manager.registerListener(this, pose, SensorManager.SENSOR_DELAY_UI)
    // 8자로 움직여 맞추는 것은 자기 센서라 그 정확도를 본다.
    manager.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD)?.let {
      manager.registerListener(this, it, SensorManager.SENSOR_DELAY_NORMAL)
    }
  }

  fun stop() {
    manager?.unregisterListener(this)
  }

  override fun onSensorChanged(event: SensorEvent) {
    if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
      accuracy = event.accuracy
      return
    }
    // 값을 다섯 개 주는 기기에서 행렬을 만들지 못하는 일이 있어 앞의 네 개만 쓴다.
    SensorManager.getRotationMatrixFromVector(matrix, event.values.copyOf(minOf(4, event.values.size)))
    send(matrix.map { it.toDouble() }, accuracy)
  }

  override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
}
