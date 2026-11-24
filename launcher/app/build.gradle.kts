plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "dev.segmenti.launcher"
    compileSdk = 34

    defaultConfig {
        applicationId = "dev.segmenti.launcher"
        minSdk = 31
        targetSdk = 34
        // Ogni build su GitHub ha un numero più alto: così l'APK nuovo si installa sopra il vecchio.
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")
    }

    signingConfigs {
        create("segmenti") {
            storeFile = file("segmenti.keystore")
            storePassword = "androiddebug"
            keyAlias = "launcher"
            keyPassword = "androiddebug"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("segmenti")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}
