package dev.segmenti.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.view.View
import kotlin.math.ceil

/** 4 tacche di segnale, accese/spente come segmenti LCD. */
class SignalView(ctx: Context, private val on: Int, private val off: Int) : View(ctx) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)

    var level: Int = 0
        set(v) {
            field = v.coerceIn(0, 4)
            invalidate()
        }

    override fun onDraw(canvas: Canvas) {
        val n = 4
        val gap = width * 0.12f
        val bw = (width - gap * (n - 1)) / n
        for (i in 0 until n) {
            val h = height * (i + 1) / n.toFloat()
            val x = i * (bw + gap)
            paint.color = if (i < level) on else off
            canvas.drawRect(x, height - h, x + bw, height.toFloat(), paint)
        }
    }
}

/** Batteria a 5 celle; il "polo" si accende quando è in carica. */
class BatteryView(ctx: Context, private val on: Int, private val off: Int) : View(ctx) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val stroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = ctx.dpf(1.5f)
        color = on
    }
    private var pct = 0
    private var charging = false

    fun set(percent: Int, isCharging: Boolean) {
        pct = percent.coerceIn(0, 100)
        charging = isCharging
        invalidate()
    }

    override fun onDraw(canvas: Canvas) {
        val s = stroke.strokeWidth
        val nubW = width * 0.08f
        val bodyR = width - nubW - s
        canvas.drawRect(s / 2, s / 2, bodyR, height - s / 2, stroke)

        fill.color = if (charging) on else off
        canvas.drawRect(bodyR + s / 2, height * 0.3f, width.toFloat(), height * 0.7f, fill)

        val cells = 5
        val lit = if (pct <= 0) 0 else ceil(pct / 20.0).toInt()
        val inset = s * 2
        val gap = s
        val left = inset
        val right = bodyR - inset
        val cw = (right - left - gap * (cells - 1)) / cells
        for (i in 0 until cells) {
            val x = left + i * (cw + gap)
            fill.color = if (i < lit) on else off
            canvas.drawRect(x, inset, x + cw, height - inset, fill)
        }
    }
}
