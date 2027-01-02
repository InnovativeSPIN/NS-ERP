package `in`.nscet.ns_erp

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Handler
import android.os.Looper
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        // ispin's chirps: 16-bit mono samples made in Dart; silent when the phone is on silent
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "ispin/sound").setMethodCallHandler { call, result ->
            val pcm = call.arguments as? ByteArray
            if (call.method != "play" || pcm == null || pcm.isEmpty()) return@setMethodCallHandler result.notImplemented()
            try {
                val track = AudioTrack.Builder()
                    .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).build())
                    .setAudioFormat(AudioFormat.Builder().setSampleRate(22050).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(pcm.size)
                    .build()
                track.write(pcm, 0, pcm.size)
                track.play()
                Handler(Looper.getMainLooper()).postDelayed({ track.release() }, pcm.size / 44L + 200)
                result.success(null)
            } catch (e: Exception) {
                result.error("sound", e.message, null)
            }
        }
    }
}
