// Calmic build settings for the BlackHole audio driver (GPL-3.0, Existential Audio).
// build-driver.sh puts this in front of BlackHole.c, before its own #ifndef defaults.
//
// Result: two devices that loop into each other.
//   "Calmic Input"       output only, the Calmic app plays the cleaned voice into it
//   "Calmic Microphone"  input only, call apps record from it

#define kDriver_Name                "Calmic"
#define kPlugIn_BundleID            "com.calmic.audio.driver"
#define kPlugIn_Icon                "BlackHole.icns"
#define kManufacturer_Name          "Calmic"

// Use the device names below as they are (no " 2ch" suffix).
#define kHas_Driver_Name_Format     false

#define kDevice_Name                "Calmic Microphone"
#define kDevice_IsHidden            false
#define kDevice_HasInput            true
#define kDevice_HasOutput           false

#define kDevice2_Name               "Calmic Input"
#define kDevice2_IsHidden           false
#define kDevice2_HasInput           false
#define kDevice2_HasOutput          true

#define kNumber_Of_Channels         2
#define kSampleRates                48000, 44100
