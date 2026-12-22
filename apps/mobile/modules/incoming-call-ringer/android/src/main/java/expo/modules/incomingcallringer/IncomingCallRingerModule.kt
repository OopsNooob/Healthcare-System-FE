package expo.modules.incomingcallringer

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class IncomingCallRingerModule : Module() {
  private var mediaPlayer: MediaPlayer? = null
  private var audioFocusRequest: Any? = null
  private var isRinging: Boolean = false

  private fun isDoNotDisturbActive(context: Context): Boolean {
    val notificationManager =
      context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        ?: return false
    val filter = notificationManager.currentInterruptionFilter
    return filter != NotificationManager.INTERRUPTION_FILTER_ALL &&
      filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN
  }

  private fun resolveVibrator(context: Context): Vibrator? {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val manager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
      manager?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }
  }

  private fun buildRingtoneAudioAttributes(): AudioAttributes {
    return AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
  }

  private fun requestRingtoneAudioFocus(
    audioManager: AudioManager?,
    attributes: AudioAttributes,
  ) {
    if (audioManager == null) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
        .setAudioAttributes(attributes)
        .setWillPauseWhenDucked(false)
        .build()
      audioFocusRequest = request
      audioManager.requestAudioFocus(request)
    } else {
      @Suppress("DEPRECATION")
      audioManager.requestAudioFocus(
        null,
        AudioManager.STREAM_RING,
        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT,
      )
    }
  }

  private fun abandonRingtoneAudioFocus(audioManager: AudioManager?) {
    if (audioManager == null) {
      audioFocusRequest = null
      return
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val req = audioFocusRequest as? AudioFocusRequest
        if (req != null) {
          audioManager.abandonAudioFocusRequest(req)
        }
      } else {
        @Suppress("DEPRECATION")
        audioManager.abandonAudioFocus(null)
      }
    } catch (_: Throwable) {
      // Ignore cleanup failures
    } finally {
      audioFocusRequest = null
    }
  }

  @Synchronized
  private fun startRingingInternal(): String {
    if (isRinging) return "already_ringing"
    val context = appContext.reactContext ?: return "unavailable"

    if (isDoNotDisturbActive(context)) {
      return "dnd"
    }

    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    val ringerMode = audioManager?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL
    if (ringerMode == AudioManager.RINGER_MODE_SILENT) {
      return "silent"
    }

    val ringtoneAttributes = buildRingtoneAudioAttributes()
    var vibrationStarted = false
    var soundStarted = false

    val vibrator = resolveVibrator(context)
    if (vibrator?.hasVibrator() == true) {
      val pattern = longArrayOf(0L, 800L, 1000L)
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          val effect = VibrationEffect.createWaveform(pattern, 0)
          val vibAttrs = VibrationAttributes.Builder()
            .setUsage(VibrationAttributes.USAGE_RINGTONE)
            .build()
          vibrator.vibrate(effect, vibAttrs)
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val effect = VibrationEffect.createWaveform(pattern, 0)
          @Suppress("DEPRECATION")
          vibrator.vibrate(effect, ringtoneAttributes)
        } else {
          @Suppress("DEPRECATION")
          vibrator.vibrate(pattern, 0)
        }
        vibrationStarted = true
      } catch (_: Throwable) {
        // Continue with audio if vibration fails on device
      }
    }

    val ringVolume = audioManager?.getStreamVolume(AudioManager.STREAM_RING) ?: 1
    if (ringerMode == AudioManager.RINGER_MODE_NORMAL && ringVolume > 0) {
      val candidateUris = linkedSetOf<Uri>()
      try {
        RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_RINGTONE)
          ?.let { candidateUris.add(it) }
      } catch (_: Throwable) {
      }
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
        ?.let { candidateUris.add(it) }
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
        ?.let { candidateUris.add(it) }
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
        ?.let { candidateUris.add(it) }

      if (candidateUris.isNotEmpty()) {
        try {
          requestRingtoneAudioFocus(audioManager, ringtoneAttributes)
        } catch (_: Throwable) {
        }
      }

      for (uri in candidateUris) {
        var player: MediaPlayer? = null
        try {
          player = MediaPlayer().apply {
            setAudioAttributes(ringtoneAttributes)
            setDataSource(context, uri)
            isLooping = true
            prepare()
            start()
          }
          mediaPlayer = player
          soundStarted = true
          break
        } catch (_: Throwable) {
          try {
            player?.release()
          } catch (_: Throwable) {
          }
        }
      }

      if (!soundStarted) {
        abandonRingtoneAudioFocus(audioManager)
      }
    }

    isRinging = soundStarted || vibrationStarted
    return when {
      soundStarted -> "ringing"
      vibrationStarted -> "vibrate_only"
      else -> "unavailable"
    }
  }

  @Synchronized
  private fun stopRingingInternal() {
    isRinging = false
    val player = mediaPlayer
    mediaPlayer = null
    if (player != null) {
      try {
        if (player.isPlaying) {
          player.stop()
        }
      } catch (_: Throwable) {
      }
      try {
        player.release()
      } catch (_: Throwable) {
      }
    }

    val context = appContext.reactContext
    if (context != null) {
      try {
        resolveVibrator(context)?.cancel()
      } catch (_: Throwable) {
      }
      val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      abandonRingtoneAudioFocus(audioManager)
    } else {
      audioFocusRequest = null
    }
  }

  @Synchronized
  private fun getRingerStateMap(): Map<String, Any> {
    val context = appContext.reactContext
    val dndActive = if (context != null) isDoNotDisturbActive(context) else false
    val audioManager = context?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    val ringerMode = audioManager?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL
    val ringVolume = audioManager?.getStreamVolume(AudioManager.STREAM_RING) ?: 0
    return mapOf(
      "dndActive" to dndActive,
      "ringerMode" to ringerMode,
      "ringVolume" to ringVolume,
      "isRinging" to isRinging,
    )
  }

  override fun definition() = ModuleDefinition {
    Name("IncomingCallRinger")

    Function("startRinging") {
      startRingingInternal()
    }

    Function("stopRinging") {
      stopRingingInternal()
    }

    Function("getRingerState") {
      getRingerStateMap()
    }

    OnActivityDestroys {
      stopRingingInternal()
    }

    OnDestroy {
      stopRingingInternal()
    }
  }
}

