package dev.segmenti.launcher

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.util.TypedValue
import android.view.View
import java.text.Normalizer
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.hypot
import kotlin.math.max

fun Context.dp(v: Int): Int = (v * resources.displayMetrics.density).toInt()

fun Context.dpf(v: Float): Float = v * resources.displayMetrics.density

object Segment {
    /** Maiuscolo e senza accenti; i caratteri che non sappiamo disegnare diventano spazi. */
    fun clean(s: String): String =
        Normalizer.normalize(s, Normalizer.Form.NFD)
            .replace(Regex("\\p{Mn}+"), "")
            .uppercase(Locale.ROOT)
            .map { c -> if (c == ' ' || Glyphs.has(c)) c else ' ' }
            .joinToString("")

    fun withAlpha(color: Int, alpha: Int): Int = (color and 0x00FFFFFF) or (alpha shl 24)
}

/**
 * Font a segmenti disegnato a mano: linee sottili con un piccolo stacco alle giunture,
 * diagonali dove servono (K, M, N, V, W, X, Y, Z). Coordinate in una cella 1x1.
 */
object Glyphs {
    private val P: Map<String, Pair<Float, Float>> = mapOf(
        "TL" to (0f to 0f), "TM" to (0.5f to 0f), "TR" to (1f to 0f),
        "ML" to (0f to 0.5f), "MM" to (0.5f to 0.5f), "MR" to (1f to 0.5f),
        "BL" to (0f to 1f), "BM" to (0.5f to 1f), "BR" to (1f to 1f),
        "Q1" to (0.25f to 1f), "Q3" to (0.75f to 1f),
        "R1" to (1f to 0.25f), "R3" to (1f to 0.75f),
        "C1" to (0.5f to 0.3f), "C2" to (0.5f to 0.75f),
    )

    // Segmenti base: a=sopra, b/c=destra, d=sotto, e/f=sinistra, g=centro, i/l=verticali centrali
    private val S: Map<String, String> = mapOf(
        "a" to "TL-TR", "b" to "TR-MR", "c" to "MR-BR", "d" to "BL-BR",
        "e" to "ML-BL", "f" to "TL-ML", "g" to "ML-MR", "g1" to "ML-MM", "g2" to "MM-MR",
        "i" to "TM-MM", "l" to "MM-BM",
    )

    private val DEF: Map<Char, String> = mapOf(
        '0' to "a b c d e f", '1' to "b c", '2' to "a b g e d", '3' to "a b g c d",
        '4' to "f g b c", '5' to "a f g c d", '6' to "a f g e d c", '7' to "a b c",
        '8' to "a b c d e f g", '9' to "a b c d f g",
        'A' to "a b c e f g", 'B' to "f e TL-TM TM-R1 R1-MM g1 MM-R3 R3-BM BM-BL", 'C' to "a f e d", 'D' to "f e TL-TM TM-MR MR-BM BM-BL",
        'E' to "a f e d g1", 'F' to "a f e g1", 'G' to "a f e d c g2", 'H' to "f e b c g",
        'I' to "a d i l", 'J' to "b c d e", 'K' to "f e ML-TR ML-BR", 'L' to "f e d",
        'M' to "f e b c TL-MM MM-TR", 'N' to "f e b c TL-BR", 'O' to "a b c d e f",
        'P' to "a b f e g", 'Q' to "a b c d e f MM-BR", 'R' to "a b f e g MM-BR",
        'S' to "a f g c d", 'T' to "a i l", 'U' to "f e d c b", 'V' to "TL-BM BM-TR",
        'W' to "TL-Q1 Q1-MM MM-Q3 Q3-TR", 'X' to "TL-BR TR-BL", 'Y' to "TL-MM TR-MM l",
        'Z' to "a TR-BL d",
        '-' to "g", '+' to "g C1-C2", '/' to "TR-BL", '\'' to "i", '_' to "d",
        '>' to "TL-MR MR-BL", '<' to "TR-ML ML-BR", '%' to "TR-BL TL-TL BR-BR",
        '?' to "a b g2 BM-BM", '!' to "i BM-BM", '=' to "g d", '*' to "TL-BR TR-BL i l",
        '&' to "g C1-C2", '(' to "TR-ML ML-BR", ')' to "TL-MR MR-BL",
        ':' to "C1-C1 C2-C2", '.' to "BM-BM", ',' to "BM-BM",
    )

    private val cache = HashMap<Char, FloatArray>()

    fun has(c: Char): Boolean = DEF.containsKey(c)

    /** Larghezza del carattere rispetto a una cella normale. */
    fun widthFactor(c: Char): Float = when (c) {
        ':', '.', ',' -> 0.3f
        '1' -> 0.35f
        ' ' -> 0.6f
        else -> 1f
    }

    /** Linee del glifo come [x1,y1,x2,y2, x1,y1,x2,y2, ...] in coordinate 0..1. */
    fun lines(c: Char): FloatArray? {
        cache[c]?.let { return it }
        val def = DEF[c] ?: return null
        val out = ArrayList<Float>()
        for (tok in def.split(" ")) {
            val seg = S[tok] ?: tok
            val (p1, p2) = seg.split("-")
            val a = P.getValue(p1)
            val b = P.getValue(p2)
            out += a.first; out += a.second; out += b.first; out += b.second
        }
        return out.toFloatArray().also { cache[c] = it }
    }
}

/** Testo a segmenti. `heightDp` è l'altezza delle lettere. */
class SegView(ctx: Context, heightDp: Float, color: Int) : View(ctx) {
    private val glyphH = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, heightDp, ctx.resources.displayMetrics)
    private val cellW = glyphH * 0.56f
    private val spacing = cellW * 0.45f
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeCap = Paint.Cap.ROUND
        strokeWidth = max(ctx.dpf(1.5f), glyphH * 0.07f)
        this.color = color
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

    private fun width(c: Char): Float = cellW * Glyphs.widthFactor(c)

    private fun textWidth(): Float {
        if (text.isEmpty()) return 0f
        return text.sumOf { (width(it) + spacing).toDouble() }.toFloat() - spacing
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val sw = paint.strokeWidth
        val w = ceil(textWidth() + sw + paddingLeft + paddingRight).toInt()
        val h = ceil(glyphH + sw + paddingTop + paddingBottom).toInt()
        setMeasuredDimension(resolveSize(w, widthMeasureSpec), resolveSize(h, heightMeasureSpec))
    }

    override fun onDraw(canvas: Canvas) {
        val sw = paint.strokeWidth
        val gap = sw * 1.1f
        var x = paddingLeft + sw / 2
        val y = paddingTop + sw / 2
        for (c in text) {
            val cw = width(c)
            val l = Glyphs.lines(c)
            if (l != null) {
                var k = 0
                while (k < l.size) {
                    var x1 = x + l[k] * cw
                    var y1 = y + l[k + 1] * glyphH
                    var x2 = x + l[k + 2] * cw
                    var y2 = y + l[k + 3] * glyphH
                    val len = hypot(x2 - x1, y2 - y1)
                    if (len < 0.01f) {
                        canvas.drawPoint(x1, y1, paint)
                    } else {
                        if (len > gap * 2.5f) {
                            val dx = (x2 - x1) / len * gap
                            val dy = (y2 - y1) / len * gap
                            x1 += dx; y1 += dy; x2 -= dx; y2 -= dy
                        }
                        canvas.drawLine(x1, y1, x2, y2, paint)
                    }
                    k += 4
                }
            }
            x += cw + spacing
        }
    }
}
