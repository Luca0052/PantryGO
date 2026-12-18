package expo.modules.pantrygoocr

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PantryGoOcrModule : Module() {
  private val reactContext: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("PantryGoOcr")

    AsyncFunction("recognizeFromUriAsync") { uriString: String, promise: Promise ->
      try {
        val context = reactContext
        val image = InputImage.fromFilePath(context, Uri.parse(uriString))
        runTextRecognition(image, promise)
      } catch (e: Exception) {
        promise.reject("MLKIT_INPUT_ERROR", e.message ?: "Failed to read image URI", e)
      }
    }

    AsyncFunction("recognizeFromBase64Async") { rawBase64: String, promise: Promise ->
      try {
        val cleaned = rawBase64.substringAfter(";base64,", rawBase64).trim()
        val decoded = Base64.decode(cleaned, Base64.DEFAULT)
        val bitmap = BitmapFactory.decodeByteArray(decoded, 0, decoded.size)
        if (bitmap == null) {
          promise.reject("MLKIT_DECODE_ERROR", "Failed to decode base64 bitmap", null)
          return@AsyncFunction
        }
        val image = InputImage.fromBitmap(bitmap, 0)
        runTextRecognition(image, promise)
      } catch (e: Exception) {
        promise.reject("MLKIT_INPUT_ERROR", e.message ?: "Failed to decode base64 image", e)
      }
    }
  }

  private fun runTextRecognition(image: InputImage, promise: Promise) {
    val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
    recognizer.process(image)
      .addOnSuccessListener { visionText ->
        try {
          promise.resolve(serializeVisionText(visionText))
        } finally {
          recognizer.close()
        }
      }
      .addOnFailureListener { err ->
        try {
          promise.reject("MLKIT_OCR_FAILED", err.message ?: "ML Kit text recognition failed", err)
        } finally {
          recognizer.close()
        }
      }
  }

  private fun serializeVisionText(visionText: Text): Map<String, Any?> {
    val linesList = mutableListOf<Map<String, Any?>>()
    for ((blockIndex, block) in visionText.textBlocks.withIndex()) {
      for ((lineIndex, line) in block.lines.withIndex()) {
        val box = line.boundingBox
        val conf = line.confidence
        linesList.add(
          mapOf(
            "text" to line.text,
            "blockIndex" to blockIndex,
            "lineIndex" to lineIndex,
            "left" to (box?.left ?: 0),
            "top" to (box?.top ?: 0),
            "right" to (box?.right ?: 0),
            "bottom" to (box?.bottom ?: 0),
            "hasBox" to (box != null),
            "confidence" to if (conf > 0f) conf.toDouble() else null
          )
        )
      }
    }
    return mapOf(
      "fullText" to visionText.text,
      "lines" to linesList
    )
  }
}
