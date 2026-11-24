package dev.segmenti.launcher

import android.content.Context
import android.graphics.Typeface
import android.util.TypedValue
import android.view.Gravity
import android.widget.FrameLayout
import android.widget.TextView
import java.text.Normalizer
import java.util.Locale

/** Font a segmenti (DSEG, licenza OFL) e utilità per il look "display LCD". */
object Segment {
    private var t7: Typeface? = null
    private var t14: Typeface? = null

    /** 7 segmenti: numeri (ora, batteria). */
    fun seg7(ctx: Context): Typeface =
        t7 ?: Typeface.createFromAsset(ctx.assets, "fonts/DSEG7Classic-Bold.ttf").also { t7 = it }

    /** 14 segmenti: lettere (nomi app, data). */
    fun seg14(ctx: Context): Typeface =
        t14 ?: Typeface.createFromAsset(ctx.assets, "fonts/DSEG14Classic-Bold.ttf").also { t14 = it }

    private const val ALLOWED =
        "!\"$%&'()*+,-./0123456789:<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ\\^_`|~"

    /** Maiuscolo, senza accenti; gli spazi diventano "!" (spazio a larghezza piena nei font DSEG). */
    fun clean(s: String): String {
        val plain = Normalizer.normalize(s, Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .uppercase(Locale.ROOT)
        return plain.map { c -> if (ALLOWED.indexOf(c) >= 0) c else '!' }.joinToString("")
    }

    /** "Segmenti spenti" che si vedono dietro le cifre, come su un vero LCD. */
    fun ghost14(len: Int): String = "~".repeat(len)

    fun withAlpha(color: Int, alpha: Int): Int = (color and 0x00FFFFFF) or (alpha shl 24)

    fun ghostOf(color: Int): Int = withAlpha(color, 0x26)
}

fun Context.dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

fun Context.dpf(v: Float): Float = v * resources.displayMetrics.density

/** Testo a segmenti con i segmenti spenti disegnati dietro. */
class SegLabel(
    ctx: Context,
    tf: Typeface,
    sizeSp: Float,
    on: Int,
    off: Int,
    gravity: Int = Gravity.START,
) : FrameLayout(ctx) {
    private val ghostView = TextView(ctx)
    private val textView = TextView(ctx)

    init {
        for (v in listOf(ghostView, textView)) {
            v.typeface = tf
            v.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp)
            v.includeFontPadding = false
            v.setSingleLine(true)
            addView(v, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, gravity))
        }
        ghostView.setTextColor(off)
        textView.setTextColor(on)
    }

    fun set(text: String, ghost: String) {
        textView.text = text
        ghostView.text = ghost
    }
}
