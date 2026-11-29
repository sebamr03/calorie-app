package dev.segmenti.launcher

import android.Manifest
import android.app.Activity
import android.app.AlertDialog
import android.app.NotificationManager
import android.app.WallpaperManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Bundle
import android.provider.AlarmClock
import android.provider.Settings
import android.telephony.SignalStrength
import android.telephony.TelephonyCallback
import android.telephony.TelephonyDisplayInfo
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

    private var on = 0

    private lateinit var timeView: SegView
    private lateinit var dateView: SegView
    private lateinit var ringerView: SegView
    private lateinit var wifiView: SegView
    private lateinit var netView: SegView
    private lateinit var batteryText: SegView
    private lateinit var batteryView: BatteryView
    private lateinit var signalView: SignalView
    private lateinit var listBox: LinearLayout
    private lateinit var scroll: ScrollView
    private lateinit var gestures: GestureDetector

    private var signalCallback: TelephonyCallback? = null
    private var displayCallback: TelephonyCallback? = null
    private var netCallback: ConnectivityManager.NetworkCallback? = null

    private var items = mutableListOf<Item>()
    /** Indice della cartella aperta, -1 = home. */
    private var openFolder = -1
    /** Tipo di rete (5G, 4G...) — mostrato quando non sei in modalità aereo. */
    private var netType = ""

    private val timeFormat = SimpleDateFormat("HH:mm", Locale.ITALIAN)
    private val dateFormat = SimpleDateFormat("EEE dd MMM", Locale.ITALIAN)

    private val tickReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = updateClock()
    }
    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = updateBattery(intent)
    }
    private val modeReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            updateRinger()
            updateAirplane()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        on = AppStore.color(this)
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

        // Serve solo per sapere se sei in 4G/5G: lo chiediamo una volta.
        if (checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED &&
            !AppStore.flag(this, "asked_phone")
        ) {
            AppStore.setFlag(this, "asked_phone")
            requestPermissions(arrayOf(Manifest.permission.READ_PHONE_STATE), 1)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        stopTelephony()
        startTelephony()
    }

    // ---------- UI ----------

    private fun seg(h: Float) = SegView(this, h, on)

    private fun buildUi(): View {
        val pad = dp(24)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.BLACK)
            setPadding(pad, dp(16), pad, dp(16))
        }

        // Barra di stato: suoneria, wifi, rete, segnale, batteria
        val status = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
        }
        fun gapAfter(v: View, w: Int, h: Int, gap: Int = 12) =
            status.addView(v, LinearLayout.LayoutParams(w, h).apply { marginEnd = dp(gap) })
        val wrap = ViewGroup.LayoutParams.WRAP_CONTENT
        ringerView = seg(11f); gapAfter(ringerView, wrap, wrap, 14)
        wifiView = seg(11f); gapAfter(wifiView, wrap, wrap)
        netView = seg(11f); gapAfter(netView, wrap, wrap, 7)
        signalView = SignalView(this, on); gapAfter(signalView, dp(22), dp(14), 16)
        batteryView = BatteryView(this, on); gapAfter(batteryView, dp(30), dp(15), 7)
        batteryText = seg(11f); status.addView(batteryText, LinearLayout.LayoutParams(wrap, wrap))
        root.addView(status, LinearLayout.LayoutParams(MATCH, WRAP))

        // Ora grande: tocco -> Orologio
        timeView = seg(64f)
        timeView.centered = true
        timeView.setPadding(0, dp(34), 0, 0)
        timeView.setOnClickListener { tap(it); openClock() }
        root.addView(timeView, LinearLayout.LayoutParams(MATCH, WRAP))

        dateView = seg(13f)
        dateView.centered = true
        dateView.setPadding(0, dp(16), 0, 0)
        root.addView(dateView, LinearLayout.LayoutParams(MATCH, WRAP))

        scroll = ScrollView(this).apply {
            isFillViewport = true
            isVerticalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_NEVER
        }
        listBox = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(0, dp(40), 0, dp(24))
        }
        scroll.addView(listBox, FrameLayout.LayoutParams(MATCH, WRAP))
        root.addView(scroll, LinearLayout.LayoutParams(MATCH, 0, 1f))

        val menu = View.OnLongClickListener {
            if (openFolder >= 0) folderMenu() else showMenu()
            true
        }
        root.setOnLongClickListener(menu)
        listBox.setOnLongClickListener(menu)
        return root
    }

    private fun addRow(label: String, onClick: () -> Unit, onLong: (() -> Unit)? = null, bottomExtra: Int = 0) {
        val row = seg(22f)
        row.centered = true
        row.text = label
        row.setPadding(0, dp(14), 0, dp(14 + bottomExtra))
        row.setOnClickListener { tap(it); onClick() }
        if (onLong != null) row.setOnLongClickListener { onLong(); true }
        listBox.addView(row, LinearLayout.LayoutParams(MATCH, WRAP))
    }

    private fun renderList() {
        listBox.removeAllViews()
        items = AppStore.load(this)
        if (items.getOrNull(openFolder) !is FolderItem) openFolder = -1
        val f = items.getOrNull(openFolder) as? FolderItem
        if (f != null) {
            addRow("< " + f.name, { closeFolder() }, { folderMenu() }, bottomExtra = 10)
            if (f.apps.isEmpty()) addRow("+ AGGIUNGI", { openPicker(openFolder) })
            f.apps.forEachIndexed { j, e -> addRow(e.label, { launch(e) }, { editFolderApp(j) }) }
            return
        }
        if (items.isEmpty()) addRow("+ AGGIUNGI", { openPicker(-1) })
        items.forEachIndexed { i, it ->
            when (it) {
                is AppItem -> addRow(it.app.label, { launch(it.app) }, { editHomeApp(i) })
                is FolderItem -> addRow(it.name + " >", { openFolder(i) }, { editFolder(i) })
            }
        }
    }

    private fun openFolder(i: Int) {
        openFolder = i
        renderList()
        scroll.scrollTo(0, 0)
    }

    private fun closeFolder() {
        openFolder = -1
        renderList()
        scroll.scrollTo(0, 0)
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
        registerReceiver(modeReceiver, IntentFilter().apply {
            addAction(AudioManager.RINGER_MODE_CHANGED_ACTION)
            addAction(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED)
            addAction(Intent.ACTION_AIRPLANE_MODE_CHANGED)
        })
        updateRinger()
        startTelephony()
        startWifi()
        updateAirplane()
        renderList()
    }

    override fun onPause() {
        super.onPause()
        for (r in listOf(tickReceiver, batteryReceiver, modeReceiver)) {
            try { unregisterReceiver(r) } catch (e: Exception) {}
        }
        stopTelephony()
        stopWifi()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) immersive()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Tasto Home premuto mentre siamo già qui: chiude la cartella e torna su.
        if (openFolder >= 0) closeFolder()
        scroll.smoothScrollTo(0, 0)
    }

    @Deprecated("Launcher: indietro chiude solo la cartella aperta")
    override fun onBackPressed() {
        if (openFolder >= 0) closeFolder()
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        gestures.onTouchEvent(ev)
        return super.dispatchTouchEvent(ev)
    }

    private fun immersive() {
        window.statusBarColor = Color.BLACK
        window.navigationBarColor = Color.BLACK
        window.insetsController?.let {
            it.hide(WindowInsets.Type.statusBars())
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    // ---------- Stato ----------

    private fun show(v: View, visible: Boolean) {
        v.visibility = if (visible) View.VISIBLE else View.GONE
    }

    private fun updateClock() {
        val now = Date()
        timeFormat.timeZone = TimeZone.getDefault()
        dateFormat.timeZone = TimeZone.getDefault()
        timeView.text = timeFormat.format(now)
        dateView.text = dateFormat.format(now).replace(".", "")
    }

    private fun updateBattery(intent: Intent) {
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        if (level < 0) return
        val pct = level * 100 / max(scale, 1)
        val st = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val charging = st == BatteryManager.BATTERY_STATUS_CHARGING || st == BatteryManager.BATTERY_STATUS_FULL
        batteryView.set(pct)
        batteryText.text = (if (charging) "+" else "") + pct
    }

    /** DND = Non disturbare, VIB = vibrazione, MUTO = silenzioso, niente = suoneria normale. */
    private fun updateRinger() {
        val nm = getSystemService(NotificationManager::class.java)
        val am = getSystemService(AudioManager::class.java)
        val dnd = nm != null && nm.currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL
        val label = when {
            dnd -> "DND"
            am?.ringerMode == AudioManager.RINGER_MODE_VIBRATE -> "VIB"
            am?.ringerMode == AudioManager.RINGER_MODE_SILENT -> "MUTO"
            else -> ""
        }
        ringerView.text = label
        show(ringerView, label.isNotEmpty())
    }

    private fun updateAirplane() {
        val airplane = Settings.Global.getInt(contentResolver, Settings.Global.AIRPLANE_MODE_ON, 0) == 1
        netView.text = if (airplane) "AEREO" else netType
        show(netView, netView.text.isNotEmpty())
        show(signalView, !airplane)
    }

    private fun startTelephony() {
        val tm = getSystemService(TelephonyManager::class.java) ?: return
        try { tm.signalStrength?.let { signalView.level = it.level } } catch (e: Exception) {}
        val sig = object : TelephonyCallback(), TelephonyCallback.SignalStrengthsListener {
            override fun onSignalStrengthsChanged(signalStrength: SignalStrength) {
                signalView.level = signalStrength.level
            }
        }
        try {
            tm.registerTelephonyCallback(mainExecutor, sig)
            signalCallback = sig
        } catch (e: Exception) {}

        if (checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED) {
            val disp = object : TelephonyCallback(), TelephonyCallback.DisplayInfoListener {
                override fun onDisplayInfoChanged(telephonyDisplayInfo: TelephonyDisplayInfo) {
                    netType = netLabel(telephonyDisplayInfo)
                    updateAirplane()
                }
            }
            try {
                tm.registerTelephonyCallback(mainExecutor, disp)
                displayCallback = disp
            } catch (e: Exception) {}
        }
    }

    private fun stopTelephony() {
        val tm = getSystemService(TelephonyManager::class.java)
        for (cb in listOfNotNull(signalCallback, displayCallback)) {
            try { tm?.unregisterTelephonyCallback(cb) } catch (e: Exception) {}
        }
        signalCallback = null
        displayCallback = null
    }

    private fun netLabel(info: TelephonyDisplayInfo): String = when (info.overrideNetworkType) {
        TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_NSA,
        TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_ADVANCED -> "5G"
        TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_LTE_CA,
        TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_LTE_ADVANCED_PRO -> "4G+"
        else -> when (info.networkType) {
            TelephonyManager.NETWORK_TYPE_NR -> "5G"
            TelephonyManager.NETWORK_TYPE_LTE -> "4G"
            TelephonyManager.NETWORK_TYPE_HSPAP, TelephonyManager.NETWORK_TYPE_HSPA,
            TelephonyManager.NETWORK_TYPE_HSDPA, TelephonyManager.NETWORK_TYPE_HSUPA,
            TelephonyManager.NETWORK_TYPE_UMTS, TelephonyManager.NETWORK_TYPE_TD_SCDMA -> "3G"
            TelephonyManager.NETWORK_TYPE_GPRS, TelephonyManager.NETWORK_TYPE_EDGE,
            TelephonyManager.NETWORK_TYPE_GSM -> "2G"
            else -> ""
        }
    }

    private fun startWifi() {
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        fun setWifi(onWifi: Boolean) = runOnUiThread {
            wifiView.text = if (onWifi) "WIFI" else ""
            show(wifiView, onWifi)
        }
        try {
            setWifi(cm.getNetworkCapabilities(cm.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true)
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) {
                    setWifi(networkCapabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI))
                }
                override fun onLost(network: Network) = setWifi(false)
            }
            cm.registerDefaultNetworkCallback(cb)
            netCallback = cb
        } catch (e: Exception) {}
    }

    private fun stopWifi() {
        val cb = netCallback ?: return
        try { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(cb) } catch (e: Exception) {}
        netCallback = null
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

    private fun openPicker(folder: Int) {
        startActivity(Intent(this, PickerActivity::class.java).putExtra(PickerActivity.EXTRA_FOLDER, folder))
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
            // Su alcuni telefoni non è permesso: resta lo swipe dal bordo in alto.
        }
    }

    // ---------- Menu e dialoghi ----------

    private fun dialog() = AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)

    private fun options(title: String?, labels: Array<String>, onPick: (Int) -> Unit) {
        val b = dialog().setItems(labels) { _, w -> onPick(w) }
        if (title != null) b.setTitle(title)
        b.show()
    }

    private fun textDialog(title: String, initial: String, onOk: (String) -> Unit) {
        val input = EditText(this).apply {
            setText(initial)
            filters = arrayOf(InputFilter.LengthFilter(AppStore.MAX_LABEL))
            setSingleLine(true)
            setSelection(text.length)
        }
        val box = FrameLayout(this).apply {
            setPadding(dp(22), dp(8), dp(22), 0)
            addView(input, FrameLayout.LayoutParams(MATCH, WRAP))
        }
        val d = dialog()
            .setTitle(title)
            .setView(box)
            .setPositiveButton("OK") { _, _ ->
                val n = input.text.toString().trim()
                if (n.isNotEmpty()) onOk(n)
            }
            .setNegativeButton("Annulla", null)
            .create()
        d.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE)
        d.show()
        input.requestFocus()
    }

    private fun <T> move(list: MutableList<T>, i: Int, delta: Int) {
        val j = i + delta
        if (j in list.indices) {
            Collections.swap(list, i, j)
            save()
        }
    }

    private fun showMenu() {
        options(null, arrayOf(
            "Aggiungi / togli app",
            "Nuova cartella",
            "Colore display",
            "Sfondo nero (home + blocco)",
            "Imposta come launcher predefinito",
            "Impostazioni telefono",
        )) { w ->
            when (w) {
                0 -> openPicker(-1)
                1 -> newFolder(null)
                2 -> chooseColor()
                3 -> blackWallpaper()
                4 -> safeStart(Intent(Settings.ACTION_HOME_SETTINGS))
                5 -> safeStart(Intent(Settings.ACTION_SETTINGS))
            }
        }
    }

    private fun newFolder(then: ((Int) -> Unit)?) {
        textDialog("Nome cartella (max ${AppStore.MAX_LABEL})", "") { name ->
            items.add(FolderItem(name, mutableListOf()))
            val idx = items.size - 1
            if (then != null) then(idx) else save()
        }
    }

    private fun chooseFolder(onPick: (FolderItem) -> Unit) {
        val folders = items.filterIsInstance<FolderItem>()
        val labels = (folders.map { it.name } + "+ Nuova cartella").toTypedArray()
        options("Sposta in…", labels) { w ->
            if (w < folders.size) onPick(folders[w])
            else newFolder { idx -> onPick(items[idx] as FolderItem) }
        }
    }

    private fun editHomeApp(i: Int) {
        val e = (items[i] as AppItem).app
        options(e.label, arrayOf("Rinomina", "Sposta su", "Sposta giù", "Metti in una cartella", "Rimuovi")) { w ->
            when (w) {
                0 -> textDialog("Nuovo nome (max ${AppStore.MAX_LABEL})", e.label) { n ->
                    items[i] = AppItem(e.copy(label = n)); save()
                }
                1 -> move(items, i, -1)
                2 -> move(items, i, 1)
                3 -> chooseFolder { f ->
                    f.apps.add(e)
                    items.removeAt(i)
                    save()
                }
                4 -> { items.removeAt(i); save() }
            }
        }
    }

    private fun editFolder(i: Int) {
        val f = items[i] as FolderItem
        options(f.name, arrayOf("Apri", "Rinomina", "Sposta su", "Sposta giù", "Elimina cartella")) { w ->
            when (w) {
                0 -> openFolder(i)
                1 -> textDialog("Nuovo nome (max ${AppStore.MAX_LABEL})", f.name) { n -> f.name = n; save() }
                2 -> move(items, i, -1)
                3 -> move(items, i, 1)
                4 -> dialog().setMessage("Eliminare la cartella \"${f.name}\"? Le app dentro tornano in home.")
                    .setPositiveButton("Elimina") { _, _ ->
                        items.removeAt(i)
                        items.addAll(f.apps.map { AppItem(it) })
                        save()
                    }
                    .setNegativeButton("Annulla", null)
                    .show()
            }
        }
    }

    private fun editFolderApp(j: Int) {
        val f = items[openFolder] as FolderItem
        val e = f.apps[j]
        options(e.label, arrayOf("Rinomina", "Sposta su", "Sposta giù", "Sposta in home", "Rimuovi")) { w ->
            when (w) {
                0 -> textDialog("Nuovo nome (max ${AppStore.MAX_LABEL})", e.label) { n ->
                    f.apps[j] = e.copy(label = n); save()
                }
                1 -> move(f.apps, j, -1)
                2 -> move(f.apps, j, 1)
                3 -> { f.apps.removeAt(j); items.add(AppItem(e)); save() }
                4 -> { f.apps.removeAt(j); save() }
            }
        }
    }

    private fun folderMenu() {
        val idx = openFolder
        val f = items.getOrNull(idx) as? FolderItem ?: return
        options(f.name, arrayOf("Aggiungi / togli app", "Rinomina cartella", "Chiudi cartella")) { w ->
            when (w) {
                0 -> openPicker(idx)
                1 -> textDialog("Nuovo nome (max ${AppStore.MAX_LABEL})", f.name) { n -> f.name = n; save() }
                2 -> closeFolder()
            }
        }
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
        AppStore.save(this, items)
        renderList()
    }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()

    private companion object {
        const val MATCH = ViewGroup.LayoutParams.MATCH_PARENT
        const val WRAP = ViewGroup.LayoutParams.WRAP_CONTENT
    }
}
