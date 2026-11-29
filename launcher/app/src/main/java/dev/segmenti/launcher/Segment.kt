package dev.segmenti.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.util.TypedValue
import android.view.View
import kotlin.math.ceil

fun Context.dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

fun Context.dpf(v: Float): Float = v * resources.displayMetrics.density

object Segment {
    /** Toglie spazi doppi e invii; il testo resta come l'ha scritto l'utente. */
    fun clean(s: String): String = s.replace(Regex("\\s+"), " ").trim()

    fun withAlpha(color: Int, alpha: Int): Int = (color and 0x00FFFFFF) or (alpha shl 24)
}

/**
 * Testo con il font di sistema. `heightDp` è l'altezza approssimativa delle lettere maiuscole
 * (stessa scala di prima), `centered` centra il testo nella larghezza della vista.
 */
class SegView(ctx: Context, heightDp: Float, color: Int) : View(ctx) {
    private val capH = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, heightDp, ctx.resources.displayMetrics)
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.FILL
        textSize = capH / 0.71f
        typeface = Typeface.create(if (heightDp >= 40f) "sans-serif-light" else "sans-serif", Typeface.NORMAL)
        this.color = color
    }

    var centered: Boolean = false
        set(v) {
            field = v
            invalidate()
        }

    var text: String = ""
        set(v) {
            val c = Segment.clean(v)
            if (c == field) return
            field = c
            requestLayout()
            invalidate()
        }

    var color: Int
        get() = paint.color
        set(v) {
            paint.color = v
            invalidate()
        }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val fm = paint.fontMetrics
        val w = ceil(paint.measureText(text) + paddingLeft + paddingRight).toInt()
        val h = ceil(fm.descent - fm.ascent + paddingTop + paddingBottom).toInt()
        setMeasuredDimension(resolveSize(w, widthMeasureSpec), resolveSize(h, heightMeasureSpec))
    }

    override fun onDraw(canvas: Canvas) {
        val fm = paint.fontMetrics
        val tw = paint.measureText(text)
        val x = if (centered) paddingLeft + (width - paddingLeft - paddingRight - tw) / 2f else paddingLeft.toFloat()
        canvas.drawText(text, x, paddingTop - fm.ascent, paint)
    }
}
