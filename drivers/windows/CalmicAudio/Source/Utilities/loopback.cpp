/*++

Calmic Audio: loopback ring buffer shared by the render ("Calmic Input")
and capture ("Calmic Microphone") endpoints. See loopback.h.

--*/

#include "definitions.h"
#include "loopback.h"

#define CALMIC_LOOPBACK_POOLTAG     'BLmC'

// 1 second of audio: far more than ever waits in the buffer.
#define LOOPBACK_SIZE               (CALMIC_LOOPBACK_SAMPLE_RATE * CALMIC_LOOPBACK_BYTES_PER_FRAME)

// Bytes per millisecond of audio (192).
#define LOOPBACK_BYTES_PER_MS       (LOOPBACK_SIZE / 1000)

// The capture side starts reading once this much audio is waiting. The small
// cushion absorbs the jitter between the two endpoints' timers.
#define LOOPBACK_TARGET_FILL        (30 * LOOPBACK_BYTES_PER_MS)

// If more than this is waiting (nobody is recording, or the reader fell
// behind), the oldest audio is dropped so latency never builds up.
#define LOOPBACK_MAX_FILL           (120 * LOOPBACK_BYTES_PER_MS)

#define FRAME_ALIGN(x)              ((x) & ~(ULONG)(CALMIC_LOOPBACK_BYTES_PER_FRAME - 1))

static KSPIN_LOCK   g_LoopbackLock;
static PBYTE        g_LoopbackBuffer = NULL;
static ULONG        g_ReadPos = 0;      // next byte the microphone reads
static ULONG        g_WritePos = 0;     // next byte the speaker writes
static ULONG        g_Fill = 0;         // bytes waiting to be read
static BOOLEAN      g_Primed = FALSE;   // TRUE once the cushion is filled

#pragma code_seg()

NTSTATUS CalmicLoopbackInitialize()
{
    KeInitializeSpinLock(&g_LoopbackLock);

    // ExAllocatePool2 returns zeroed memory.
    g_LoopbackBuffer = (PBYTE)ExAllocatePool2(POOL_FLAG_NON_PAGED, LOOPBACK_SIZE, CALMIC_LOOPBACK_POOLTAG);
    if (g_LoopbackBuffer == NULL)
    {
        return STATUS_INSUFFICIENT_RESOURCES;
    }

    g_ReadPos = 0;
    g_WritePos = 0;
    g_Fill = 0;
    g_Primed = FALSE;
    return STATUS_SUCCESS;
}

VOID CalmicLoopbackCleanup()
{
    if (g_LoopbackBuffer != NULL)
    {
        ExFreePoolWithTag(g_LoopbackBuffer, CALMIC_LOOPBACK_POOLTAG);
        g_LoopbackBuffer = NULL;
    }
}

VOID CalmicLoopbackWrite(
    _In_reads_bytes_(Length) const BYTE* Data,
    _In_ ULONG Length
)
{
    if (g_LoopbackBuffer == NULL || Data == NULL)
    {
        return;
    }

    Length = FRAME_ALIGN(Length);
    if (Length == 0)
    {
        return;
    }

    // Only the newest second can ever be kept.
    if (Length > LOOPBACK_SIZE)
    {
        Data += Length - LOOPBACK_SIZE;
        Length = LOOPBACK_SIZE;
    }

    KIRQL oldIrql;
    KeAcquireSpinLock(&g_LoopbackLock, &oldIrql);

    ULONG remaining = Length;
    const BYTE* src = Data;
    while (remaining > 0)
    {
        ULONG run = min(remaining, LOOPBACK_SIZE - g_WritePos);
        RtlCopyMemory(g_LoopbackBuffer + g_WritePos, src, run);
        g_WritePos = (g_WritePos + run) % LOOPBACK_SIZE;
        src += run;
        remaining -= run;
    }

    g_Fill += Length;
    if (g_Fill > LOOPBACK_MAX_FILL)
    {
        // Keep only the newest cushion of audio.
        g_Fill = LOOPBACK_TARGET_FILL;
        g_ReadPos = (g_WritePos + LOOPBACK_SIZE - LOOPBACK_TARGET_FILL) % LOOPBACK_SIZE;
    }

    KeReleaseSpinLock(&g_LoopbackLock, oldIrql);
}

VOID CalmicLoopbackRead(
    _Out_writes_bytes_(Length) BYTE* Data,
    _In_ ULONG Length
)
{
    if (Data == NULL || Length == 0)
    {
        return;
    }

    ULONG copied = 0;

    if (g_LoopbackBuffer != NULL)
    {
        KIRQL oldIrql;
        KeAcquireSpinLock(&g_LoopbackLock, &oldIrql);

        if (!g_Primed && g_Fill >= LOOPBACK_TARGET_FILL)
        {
            g_Primed = TRUE;
        }

        if (g_Primed)
        {
            ULONG available = FRAME_ALIGN(min(g_Fill, Length));
            while (copied < available)
            {
                ULONG run = min(available - copied, LOOPBACK_SIZE - g_ReadPos);
                RtlCopyMemory(Data + copied, g_LoopbackBuffer + g_ReadPos, run);
                g_ReadPos = (g_ReadPos + run) % LOOPBACK_SIZE;
                copied += run;
            }
            g_Fill -= copied;

            // Ran dry: wait for a fresh cushion instead of crackling.
            if (copied < Length)
            {
                g_Primed = FALSE;
            }
        }

        KeReleaseSpinLock(&g_LoopbackLock, oldIrql);
    }

    // Whatever could not be filled is silence.
    if (copied < Length)
    {
        RtlZeroMemory(Data + copied, Length - copied);
    }
}
