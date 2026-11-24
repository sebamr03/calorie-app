package dev.segmenti.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.view.View
import kotlin.math.ceil

/** Tacche di segnale: si disegnano solo quelle accese, più una base sottile come riferimento. */
class SignalView(ctx: Context, private val on: Int) : View(ctx) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val base = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = ctx.dpf(1f) }

    var level: Int = 0
        set(v) {
            field = v.coerceIn(0, 4)
            invalidate()
        }

    override fun onDraw(canvas: Canvas) {
        val n = 4
        val gap = width * 0.14f
        val bw = (width - gap * (n - 1)) / n
        paint.color = on
        base.color = on
        canvas.drawLine(0f, height - base.strokeWidth / 2, width.toFloat(), height - base.strokeWidth / 2, base)
        for (i in 0 until level) {
            val h = height * (i + 1) / n.toFloat()
            val x = i * (bw + gap)
            canvas.drawRect(x, height - h, x + bw, height.toFloat(), paint)
        }
    }
}

/** Batteria a 5 celle: contorno + solo le celle piene. */
class BatteryView(ctx: Context, private val on: Int) : View(ctx) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = on }
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = ctx.dpf(1.5f)
        color = on
    }
    private var pct = 0

    fun set(percent: Int) {
        pct = percent.coerceIn(0, 100)
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val s = stroke.strokeWidth
        val nubW = width * 0.08f
        val bodyR = width - nubW - s
        canvas.drawRect(s / 2, s / 2, bodyR, height - s / 2, stroke)
        canvas.drawRect(bodyR + s / 2, height * 0.3f, width.toFloat(), height * 0.7f, fill)

        val cells = 5
        val lit = if (pct <= 0) 0 else ceil(pct / 20.0).toInt()
        val inset = s * 2
        val gap = s
        val right = bodyR - inset
        val cw = (right - inset - gap * (cells - 1)) / cells
        for (i in 0 until lit) {
            val x = inset + i * (cw + gap)
            canvas.drawRect(x, inset, x + cw, height - inset, fill)
        }
    }
}
