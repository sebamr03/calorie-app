package dev.segmenti.launcher

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class Entry(val pkg: String, val activity: String, val label: String) {
    val key: String get() = "$pkg/$activity"
}

/** Una riga della home: un'app oppure una cartella di app. */
sealed class Item
data class AppItem(val app: Entry) : Item()
data class FolderItem(var name: String, val apps: MutableList<Entry>) : Item()

/** Salva home (app + cartelle, con nomi personalizzati) e colore del display. */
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

    private fun entry(o: JSONObject) = Entry(o.getString("p"), o.getString("a"), o.getString("l"))

    private fun json(e: Entry) = JSONObject().put("p", e.pkg).put("a", e.activity).put("l", e.label)

    fun load(ctx: Context): MutableList<Item> {
        val raw = prefs(ctx).getString(KEY_APPS, null) ?: return mutableListOf()
        return try {
            val arr = JSONArray(raw)
            MutableList(arr.length()) { i ->
                val o = arr.getJSONObject(i)
                if (o.optString("t", "a") == "f") {
                    val a = o.getJSONArray("apps")
                    FolderItem(o.getString("n"), MutableList(a.length()) { j -> entry(a.getJSONObject(j)) })
                } else {
                    AppItem(entry(o))
                }
            }
        } catch (e: Exception) {
            mutableListOf()
        }
    }

    fun save(ctx: Context, list: List<Item>) {
        val arr = JSONArray()
        for (it in list) {
            when (it) {
                is AppItem -> arr.put(json(it.app).put("t", "a"))
                is FolderItem -> {
                    val a = JSONArray()
                    it.apps.forEach { e -> a.put(json(e)) }
                    arr.put(JSONObject().put("t", "f").put("n", it.name).put("apps", a))
                }
            }
        }
        prefs(ctx).edit().putString(KEY_APPS, arr.toString()).apply()
    }

    fun color(ctx: Context): Int = prefs(ctx).getInt(KEY_COLOR, COLORS[0].second)

    fun setColor(ctx: Context, color: Int) {
        prefs(ctx).edit().putInt(KEY_COLOR, color).apply()
    }

    fun flag(ctx: Context, name: String): Boolean = prefs(ctx).getBoolean(name, false)

    fun setFlag(ctx: Context, name: String) {
        prefs(ctx).edit().putBoolean(name, true).apply()
    }
}
