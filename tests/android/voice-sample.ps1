$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$output = Join-Path $PSScriptRoot '../../android/app/src/androidTest/assets'
$null = New-Item -ItemType Directory -Force -Path $output
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
$audio = New-Object IO.MemoryStream
try {
    $speaker.SelectVoiceByHints('NotSet', 'NotSet', 0, [Globalization.CultureInfo]::GetCultureInfo('zh-CN'))
    $format = [System.Speech.AudioFormat.SpeechAudioFormatInfo]::new(16000, 'Sixteen', 'Mono')
    $speaker.SetOutputToAudioStream($audio, $format)
    $speaker.Speak('今天天气很好。')
    $speaker.SetOutputToNull()
    [IO.File]::WriteAllBytes((Join-Path $output 'probe.pcm'), $audio.ToArray())
} finally {
    $speaker.Dispose()
    $audio.Dispose()
}
