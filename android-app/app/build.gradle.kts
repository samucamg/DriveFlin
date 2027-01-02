plugins { id("com.android.application") }

android {
    namespace = "br.com.wtvplus"
    compileSdk = 35

    defaultConfig {
        applicationId = "br.com.wtvplus"
        minSdk = 23
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    flavorDimensions += "device"
    productFlavors {
        create("mobile") {
            dimension = "device"
            applicationIdSuffix = ".mobile"
            resValue("string", "app_name", "WTV+")
        }
        create("tv") {
            dimension = "device"
            applicationIdSuffix = ".tv"
            resValue("string", "app_name", "WTV+ TV")
        }
    }
}
