package dev.segmenti.launcher

import android.app.Activity
import android.app.AlertDialog
import android.app.WallpaperManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.os.BatteryManager
import android.os.Bundle
import android.provider.AlarmClock
import android.provider.Settings
import android.telephony.SignalStrength
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import android.text.InputFilter
import android.view.GestureDetector
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Toast
import java.text.SimpleDateFormat
import java.util.Collections
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs
import kotlin.math.max

class MainActivity : Activity() {

    private lateinit var seg7: Typeface
    private lateinit var seg14: Typeface
    private var on = 0
    private var off = 0

    private lateinit var timeLabel: SegLabel
    private lateinit var dateLabel: SegLabel
    private lateinit var batteryLabel: SegLabel
    private lateinit var batteryView: BatteryView
    private lateinit var signalView: SignalView
    private lateinit var listBox: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var gestures: GestureDetector

    private var telephonyCallback: TelephonyCallback? = null
    private var entries = mutableListOf<Entry>()

    private val timeFormat = SimpleDateFormat("HH:mm", Locale.ITALIAN)
    private val dateFormat = SimpleDateFormat("EEE dd MMM", Locale.ITALIAN)

    private val tickReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = updateClock()
    }
    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = updateBattery(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        seg7 = Segment.seg7(this)
        seg14 = Segment.seg14(this)
        on = AppStore.color(this)
        off = Segment.ghostOf(on)
        setContentView(buildUi())

        gestures = GestureDetector(this, object : GestureDetector.SimpleOnGestureListener() {
            override fun onFling(e1: MotionEvent?, e2: MotionEvent, velocityX: Float, velocityY: Float): Boolean {
                if (e1 == null) return false
                val dy = e2.y - e1.y
                val dx = e2.x - e1.x
                if (dy > dp(100) && abs(dy) > abs(dx) * 1.5f && scroll.scrollY == 0) {
                    expandNotifications()
                    return true
                }
                return false
            }
        })
    }

    // ---------- UI ----------

    private fun buildUi(): View {
        val pad = dp(24)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            setPadding(pad, dp(14), pad, dp(16))
        }

        // Riga di stato: segnale + batteria in alto a destra
        val status = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
        }
        signalView = SignalView(this, on, off)
        status.addView(signalView, LinearLayout.LayoutParams(dp(24), dp(16)).apply { marginEnd = dp(16) })
        batteryView = BatteryView(this, on, off)
        status.addView(batteryView, LinearLayout.LayoutParams(dp(32), dp(16)).apply { marginEnd = dp(8) })
        batteryLabel = SegLabel(this, seg7, 15f, on, off, Gravity.END)
        status.addView(batteryLabel, LinearLayout.LayoutParams(WRAP, WRAP))
        root.addView(status, LinearLayout.LayoutParams(MATCH, WRAP))

        // Ora grande: tocco -> app Orologio
        timeLabel = SegLabel(this, seg7, 76f, on, off)
        timeLabel.setPadding(0, dp(30), 0, 0)
        timeLabel.setOnClickListener { tap(it); openClock() }
        root.addView(timeLabel, LinearLayout.LayoutParams(WRAP, WRAP))

        dateLabel = SegLabel(this, seg14, 17f, on, off)
        dateLabel.setPadding(0, dp(14), 0, 0)
        root.addView(dateLabel, LinearLayout.LayoutParams(WRAP, WRAP))

        // Lista app
        scroll = ScrollView(this).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
        }
        listBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(44), 0, dp(24))
        }
        scroll.addView(listBox, FrameLayout.LayoutParams(MATCH, WRAP))
        root.addView(scroll, LinearLayout.LayoutParams(MATCH, 0, 1f))

        // Pressione lunga sullo sfondo -> menu
        val menu = View.OnLongClickListener { showMenu(); true }
        root.setOnLongClickListener(menu)
        listBox.setOnLongClickListener(menu)
        return root
    }

    private fun renderList() {
        listBox.removeAllViews()
        entries = AppStore.load(this)
        if (entries.isEmpty()) {
            val hint = SegLabel(this, seg14, 26f, on, off)
            val t = Segment.clean("+ AGGIUNGI")
            hint.set(t, Segment.ghost14(t.length))
            hint.setPadding(0, dp(14), 0, dp(14))
            hint.setOnClickListener { tap(it); openPicker() }
            listBox.addView(hint, LinearLayout.LayoutParams(MATCH, WRAP))
            return
        }
        entries.forEachIndexed { i, e ->
            val row = SegLabel(this, seg14, 28f, on, off)
            val t = Segment.clean(e.label)
            row.set(t, Segment.ghost14(t.length))
            row.setPadding(0, dp(15), 0, dp(15))
            row.setOnClickListener { tap(it); launch(e) }
            row.setOnLongClickListener { editEntry(i); true }
            listBox.addView(row, LinearLayout.LayoutParams(MATCH, WRAP))
        }
    }

    private fun tap(v: View) {
        v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
        v.alpha = 0.35f
        v.animate().alpha(1f).setDuration(180).start()
    }

    // ---------- Ciclo di vita ----------

    override fun onResume() {
        super.onResume()
        immersive()
        updateClock()
        registerReceiver(tickReceiver, IntentFilter().apply {
            addAction(Intent.ACTION_TIME_TICK)
            addAction(Intent.ACTION_TIME_CHANGED)
            addAction(Intent.ACTION_TIMEZONE_CHANGED)
        })
        registerReceiver(batteryReceiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.let { updateBattery(it) }
        startSignal()
        renderList()
    }

    override fun onPause() {
        super.onPause()
        try { unregisterReceiver(tickReceiver) } catch (e: Exception) {}
        try { unregisterReceiver(batteryReceiver) } catch (e: Exception) {}
        stopSignal()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        scroll.smoothScrollTo(0, 0)
    }

    @Deprecated("Launcher: il tasto indietro non fa nulla")
    override fun onBackPressed() {
        // Siamo la home: niente da chiudere.
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        gestures.onTouchEvent(ev)
        return super.dispatchTouchEvent(ev)
    }

    /** Nasconde la barra di stato di sistema: ora, segnale e batteria li disegniamo noi. */
    private fun immersive() {
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        window.insetsController?.let {
            it.hide(WindowInsets.Type.statusBars())
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    // ---------- Stato ----------

    private fun updateClock() {
        val now = Date()
        timeFormat.timeZone = TimeZone.getDefault()
        dateFormat.timeZone = TimeZone.getDefault()
        timeLabel.set(timeFormat.format(now), "88:88")
        val d = Segment.clean(dateFormat.format(now).replace(".", ""))
        dateLabel.set(d, Segment.ghost14(d.length))
    }

    private fun updateBattery(intent: Intent) {
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        if (level < 0) return
        val pct = level * 100 / max(scale, 1)
        val st = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL
        batteryView.set(pct, charging)
        batteryLabel.set(pct.toString().padStart(3, '!'), "888")
    }

    private fun startSignal() {
        val tm = getSystemService(TelephonyManager::class.java) ?: return
        try { tm.signalStrength?.let { signalView.level = it.level } } catch (e: Exception) {}
        val cb = object : TelephonyCallback(), TelephonyCallback.SignalStrengthsListener {
            override fun onSignalStrengthsChanged(signalStrength: SignalStrength) {
                signalView.level = signalStrength.level
            }
        }
        try {
            tm.registerTelephonyCallback(mainExecutor, cb)
            telephonyCallback = cb
        } catch (e: Exception) {}
    }

    private fun stopSignal() {
        val cb = telephonyCallback ?: return
        try { getSystemService(TelephonyManager::class.java)?.unregisterTelephonyCallback(cb) } catch (e: Exception) {}
        telephonyCallback = null
    }

    // ---------- Azioni ----------

    private fun launch(e: Entry) {
        val i = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setComponent(ComponentName(e.pkg, e.activity))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        try {
            startActivity(i)
        } catch (ex: Exception) {
            val fallback = packageManager.getLaunchIntentForPackage(e.pkg)
            if (fallback == null || !safeStart(fallback)) toast("App non trovata: tienila premuta per rimuoverla")
        }
    }

    private fun openClock() {
        if (!safeStart(Intent(AlarmClock.ACTION_SHOW_ALARMS))) toast("Nessuna app orologio trovata")
    }

    private fun openPicker() {
        startActivity(Intent(this, PickerActivity::class.java))
    }

    private fun safeStart(i: Intent): Boolean = try {
        startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    } catch (e: Exception) {
        false
    }

    private fun expandNotifications() {
        try {
            val sb = getSystemService("statusbar")
            Class.forName("android.app.StatusBarManager").getMethod("expandNotificationsPanel").invoke(sb)
        } catch (t: Throwable) {
            // Alcuni telefoni non lo permettono: si può sempre scorrere dal bordo in alto.
        }
    }

    private fun dialog() = AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)

    private fun showMenu() {
        val items = arrayOf(
            "Aggiungi / togli app",
            "Colore display",
            "Sfondo nero (home + blocco)",
            "Imposta come launcher predefinito",
            "Impostazioni telefono",
        )
        dialog().setItems(items) { _, w ->
            when (w) {
                0 -> openPicker()
                1 -> chooseColor()
                2 -> blackWallpaper()
                3 -> safeStart(Intent(Settings.ACTION_HOME_SETTINGS))
                4 -> safeStart(Intent(Settings.ACTION_SETTINGS))
            }
        }.show()
    }

    private fun editEntry(i: Int) {
        val e = entries[i]
        val items = arrayOf("Rinomina", "Sposta su", "Sposta giù", "Rimuovi")
        dialog().setTitle(e.label).setItems(items) { _, w ->
            when (w) {
                0 -> rename(i)
                1 -> if (i > 0) { Collections.swap(entries, i, i - 1); save() }
                2 -> if (i < entries.size - 1) { Collections.swap(entries, i, i + 1); save() }
                3 -> { entries.removeAt(i); save() }
            }
        }.show()
    }

    private fun rename(i: Int) {
        val e = entries[i]
        val input = EditText(this).apply {
            setText(e.label)
            filters = arrayOf(InputFilter.LengthFilter(AppStore.MAX_LABEL))
            setSingleLine(true)
            setSelection(text.length)
        }
        val box = FrameLayout(this).apply {
            setPadding(dp(22), dp(8), dp(22), 0)
            addView(input, FrameLayout.LayoutParams(MATCH, WRAP))
        }
        val d = dialog()
            .setTitle("Nuovo nome (max ${AppStore.MAX_LABEL})")
            .setView(box)
            .setPositiveButton("OK") { _, _ ->
                val n = input.text.toString().trim()
                if (n.isNotEmpty()) {
                    entries[i] = e.copy(label = n)
                    save()
                }
            }
            .setNegativeButton("Annulla", null)
            .create()
        d.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        d.show()
        input.requestFocus()
    }

    private fun chooseColor() {
        val names = AppStore.COLORS.map { it.first }.toTypedArray()
        val current = AppStore.COLORS.indexOfFirst { it.second == on }
        dialog().setTitle("Colore display").setSingleChoiceItems(names, current) { d, w ->
            AppStore.setColor(this, AppStore.COLORS[w].second)
            d.dismiss()
            recreate()
        }.show()
    }

    private fun blackWallpaper() {
        dialog()
            .setMessage("Imposto uno sfondo nero sia sulla home sia sulla schermata di blocco?")
            .setPositiveButton("Sì") { _, _ ->
                Thread {
                    val ok = try {
                        val m = resources.displayMetrics
                        val bmp = Bitmap.createBitmap(max(m.widthPixels, 1), max(m.heightPixels, 1), Bitmap.Config.ARGB_8888)
                        bmp.eraseColor(Color.BLACK)
                        WallpaperManager.getInstance(this)
                            .setBitmap(bmp, null, true, WallpaperManager.FLAG_SYSTEM or WallpaperManager.FLAG_LOCK)
                        true
                    } catch (t: Throwable) {
                        false
                    }
                    runOnUiThread { toast(if (ok) "Sfondo nero impostato" else "Impossibile cambiare lo sfondo") }
                }.start()
            }
            .setNegativeButton("No", null)
            .show()
    }

    private fun save() {
        AppStore.save(this, entries)
        renderList()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    private companion object {
        const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
        const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
    }
}
