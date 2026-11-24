package dev.segmenti.launcher

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class Entry(val pkg: String, val activity: String, val label: String) {
    val key: String get() = "$pkg/$activity"
}

/** Salva la lista di app (con i nomi personalizzati) e il colore del display. */
object AppStore {
    private const val FILE = "segmenti"
    private const val KEY_APPS = "apps"
    private const val KEY_COLOR = "color"
    const val MAX_LABEL = 12

    val COLORS: List<Pair<String, Int>> = listOf(
        "Bianco" to 0xFFF2F2F2.toInt(),
        "Verde LCD" to 0xFF3DFF6E.toInt(),
        "Ambra" to 0xFFFFB000.toInt(),
        "Rosso LED" to 0xFFFF3B30.toInt(),
        "Ciano" to 0xFF4FD8FF.toInt(),
    )

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun load(ctx: Context): MutableList<Entry> {
        val raw = prefs(ctx).getString(KEY_APPS, null) ?: return mutableListOf()
        return try {
            val arr = JSONArray(raw)
            MutableList(arr.length()) { i ->
                val o = arr.getJSONObject(i)
                Entry(o.getString("p"), o.getString("a"), o.getString("l"))
            }
        } catch (e: Exception) {
            mutableListOf()
        }
    }

    fun save(ctx: Context, list: List<Entry>) {
        val arr = JSONArray()
        list.forEach { arr.put(JSONObject().put("p", it.pkg).put("a", it.activity).put("l", it.label)) }
        prefs(ctx).edit().putString(KEY_APPS, arr.toString()).apply()
    }

    fun color(ctx: Context): Int = prefs(ctx).getInt(KEY_COLOR, COLORS[0].second)

    fun setColor(ctx: Context, color: Int) {
        prefs(ctx).edit().putInt(KEY_COLOR, color).apply()
    }
}
