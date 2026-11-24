package dev.segmenti.launcher

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView

/** Scelta delle app da mostrare in home: tocca per accendere/spegnere, poi OK. */
class PickerActivity : Activity() {

    private class Item(val pkg: String, val activity: String, val label: String, var checked: Boolean) {
        val key: String get() = "$pkg/$activity"
    }

    private val items = mutableListOf<Item>()
    private var on = 0
    private var dim = 0
    private lateinit var seg14: Typeface
    private lateinit var adapter: BaseAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        seg14 = Segment.seg14(this)
        on = AppStore.color(this)
        dim = Segment.withAlpha(on, 0x55)

        val current = AppStore.load(this).map { it.key }.toSet()
        val query = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val found = packageManager.queryIntentActivities(query, 0)
        found.filter { it.activityInfo.packageName != packageName }
            .map { Item(it.activityInfo.packageName, it.activityInfo.name, it.loadLabel(packageManager).toString(), false) }
            .distinctBy { it.key }
            .sortedBy { it.label.lowercase() }
            .forEach { item ->
                item.checked = item.key in current
                items.add(item)
            }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            setPadding(dp(24), dp(20), dp(24), dp(16))
        }

        val header = SegLabel(this, seg14, 22f, on, Segment.ghostOf(on))
        val h = Segment.clean("SCEGLI APP")
        header.set(h, Segment.ghost14(h.length))
        header.setPadding(0, 0, 0, dp(18))
        root.addView(header)

        val list = ListView(this).apply {
            divider = null
            setBackgroundColor(Color.BLACK)
            cacheColorHint = Color.BLACK
            selector = ColorDrawable(Color.TRANSPARENT)
            isVerticalScrollBarEnabled = false
        }
        adapter = object : BaseAdapter() {
            override fun getCount(): Int = items.size
            override fun getItem(position: Int): Any = items[position]
            override fun getItemId(position: Int): Long = position.toLong()
            override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
                val tv = (convertView as? TextView) ?: TextView(this@PickerActivity).apply {
                    typeface = seg14
                    setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
                    setSingleLine(true)
                    includeFontPadding = false
                    setPadding(0, dp(12), 0, dp(12))
                }
                val item = items[position]
                tv.text = (if (item.checked) "*!" else "-!") + Segment.clean(item.label).take(16)
                tv.setTextColor(if (item.checked) on else dim)
                return tv
            }
        }
        list.adapter = adapter
        list.setOnItemClickListener { _, view, pos, _ ->
            items[pos].checked = !items[pos].checked
            view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
            adapter.notifyDataSetChanged()
        }
        root.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        val ok = SegLabel(this, seg14, 28f, on, Segment.ghostOf(on), Gravity.END)
        ok.set("OK", "~~")
        ok.setPadding(0, dp(16), 0, dp(8))
        ok.setOnClickListener { saveAndClose() }
        root.addView(ok, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        setContentView(root)
    }

    /** Tiene ordine e nomi personalizzati delle app già presenti; aggiunge in fondo le nuove. */
    private fun saveAndClose() {
        val old = AppStore.load(this)
        val checked = items.filter { it.checked }
        val checkedKeys = checked.map { it.key }.toSet()
        val kept = old.filter { it.key in checkedKeys }
        val keptKeys = kept.map { it.key }.toSet()
        val added = checked.filter { it.key !in keptKeys }
            .map { Entry(it.pkg, it.activity, it.label.take(AppStore.MAX_LABEL)) }
        AppStore.save(this, kept + added)
        finish()
    }
}
