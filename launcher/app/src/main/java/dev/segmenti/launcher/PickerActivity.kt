package dev.segmenti.launcher

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.widget.BaseAdapter
import android.widget.LinearLayout
import android.widget.ListView

/**
 * Scelta delle app: tocca per selezionare, poi OK.
 * EXTRA_FOLDER = -1 per la home, altrimenti l'indice della cartella.
 */
class PickerActivity : Activity() {

    companion object {
        const val EXTRA_FOLDER = "folder"
    }

    private class Pick(val pkg: String, val activity: String, val label: String, var checked: Boolean) {
        val key: String get() = "$pkg/$activity"
    }

    private val picks = mutableListOf<Pick>()
    private var on = 0
    private var dim = 0
    private var folder = -1
    private lateinit var adapter: BaseAdapter

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        on = AppStore.color(this)
        dim = Segment.withAlpha(on, 0x66)

        val all = AppStore.load(this)
        folder = intent.getIntExtra(EXTRA_FOLDER, -1)
        val target = all.getOrNull(folder) as? FolderItem
        if (target == null) folder = -1
        val current = (target?.apps ?: all.filterIsInstance<AppItem>().map { it.app }).map { it.key }.toSet()

        val query = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val found = packageManager.queryIntentActivities(query, 0)
        found.filter { it.activityInfo.packageName != packageName }
            .map { Pick(it.activityInfo.packageName, it.activityInfo.name, it.loadLabel(packageManager).toString(), false) }
            .distinctBy { it.key }
            .sortedBy { it.label.lowercase() }
            .forEach { p ->
                p.checked = p.key in current
                picks.add(p)
            }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            setPadding(dp(24), dp(24), dp(24), dp(16))
        }

        val header = SegView(this, 16f, on)
        header.text = target?.name ?: "SCEGLI APP"
        header.setPadding(0, 0, 0, dp(20))
        root.addView(header)

        val list = ListView(this).apply {
            divider = null
            setBackgroundColor(Color.BLACK)
            cacheColorHint = Color.BLACK
            selector = ColorDrawable(Color.TRANSPARENT)
            isVerticalScrollBarEnabled = false
        }
        adapter = object : BaseAdapter() {
            override fun getCount(): Int = picks.size
            override fun getItem(position: Int): Any = picks[position]
            override fun getItemId(position: Int): Long = position.toLong()
            override fun getView(position: Int, convertView: View?, parent: ViewGroup?): View {
                val v = (convertView as? SegView) ?: SegView(this@PickerActivity, 14f, on).apply {
                    setPadding(0, dp(13), 0, dp(13))
                    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
                }
                val p = picks[position]
                v.text = (if (p.checked) "+ " else "  ") + Segment.clean(p.label).take(18)
                v.color = if (p.checked) on else dim
                return v
            }
        }
        list.adapter = adapter
        list.setOnItemClickListener { _, view, pos, _ ->
            picks[pos].checked = !picks[pos].checked
            view.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
            adapter.notifyDataSetChanged()
        }
        root.addView(list, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))

        val okRow = LinearLayout(this).apply { gravity = Gravity.END }
        val ok = SegView(this, 22f, on)
        ok.text = "OK"
        ok.setPadding(dp(24), dp(18), 0, dp(8))
        ok.setOnClickListener { saveAndClose() }
        okRow.addView(ok)
        root.addView(okRow, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        setContentView(root)
    }

    /** Tiene ordine e nomi personalizzati delle app già presenti; aggiunge in fondo le nuove. */
    private fun saveAndClose() {
        val all = AppStore.load(this)
        val checked = picks.filter { it.checked }
        val checkedKeys = checked.map { it.key }.toSet()
        fun newOnes(existing: Set<String>) = checked.filter { it.key !in existing }
            .map { Entry(it.pkg, it.activity, it.label.take(AppStore.MAX_LABEL)) }

        val target = all.getOrNull(folder) as? FolderItem
        val result: List<Item> = if (target != null) {
            val kept = target.apps.filter { it.key in checkedKeys }
            val added = newOnes(kept.map { it.key }.toSet())
            target.apps.clear()
            target.apps.addAll(kept + added)
            all
        } else {
            val kept = all.filter { it !is AppItem || it.app.key in checkedKeys }
            val keptKeys = kept.filterIsInstance<AppItem>().map { it.app.key }.toSet()
            kept + newOnes(keptKeys).map { AppItem(it) }
        }
        AppStore.save(this, result)
        finish()
    }
}
