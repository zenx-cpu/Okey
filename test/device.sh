#!/bin/bash
set -e
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell am start -W -n com.zenx.okey/.MainActivity
sleep 12
node test/device.test.js 2>&1 | tee device.log
exit ${PIPESTATUS[0]}
