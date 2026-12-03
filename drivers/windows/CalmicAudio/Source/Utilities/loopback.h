/*++

Calmic Audio: loopback between the two endpoints of the driver.

    Calmic app ──► "Calmic Input" (render endpoint)
                         │  CalmicLoopbackWrite()
                         ▼
                   ring buffer (non-paged, 1 s)
                         │  CalmicLoopbackRead()
                         ▼
    Zoom / Meet ◄── "Calmic Microphone" (capture endpoint)

Both endpoints only support 48 kHz, 16-bit, stereo PCM, so audio is copied
byte for byte. Everything here may run at DISPATCH_LEVEL (timer DPC and
position queries), so the buffer is non-paged and guarded by a spin lock.

--*/

#ifndef _CALMIC_LOOPBACK_H_
#define _CALMIC_LOOPBACK_H_

#define CALMIC_LOOPBACK_SAMPLE_RATE      48000
#define CALMIC_LOOPBACK_BYTES_PER_FRAME  4          // 16-bit stereo

// Call once from DriverEntry (PASSIVE_LEVEL).
NTSTATUS CalmicLoopbackInitialize();

// Call from DriverUnload, and when DriverEntry fails (PASSIVE_LEVEL).
VOID CalmicLoopbackCleanup();

// Render side: audio played into "Calmic Input". IRQL <= DISPATCH_LEVEL.
VOID CalmicLoopbackWrite(
    _In_reads_bytes_(Length) const BYTE* Data,
    _In_ ULONG Length
);

// Capture side: fills the "Calmic Microphone" buffer. Silence when nothing
// has been played. IRQL <= DISPATCH_LEVEL.
VOID CalmicLoopbackRead(
    _Out_writes_bytes_(Length) BYTE* Data,
    _In_ ULONG Length
);

#endif // _CALMIC_LOOPBACK_H_
