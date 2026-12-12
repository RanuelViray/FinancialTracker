$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$repoRoot = Split-Path -Parent $PSScriptRoot
$brandingPath = Join-Path $repoRoot 'assets/branding'
$sourcePath = Join-Path $brandingPath 'virave-logo.png'
$source = [System.Drawing.Bitmap]::new($sourcePath)
$background = [System.Drawing.Color]::FromArgb(1, 20, 15)

function Get-UnmattedColor {
  param(
    [System.Drawing.Color]$Pixel,
    [double]$Alpha
  )

  $inverse = 1.0 - $Alpha
  $red = [Math]::Max(0, [Math]::Min(255, [int][Math]::Round(($Pixel.R - ($background.R * $inverse)) / $Alpha)))
  $green = [Math]::Max(0, [Math]::Min(255, [int][Math]::Round(($Pixel.G - ($background.G * $inverse)) / $Alpha)))
  $blue = [Math]::Max(0, [Math]::Min(255, [int][Math]::Round(($Pixel.B - ($background.B * $inverse)) / $Alpha)))
  return [System.Drawing.Color]::FromArgb($Pixel.A, $red, $green, $blue)
}

function Remove-BrandBackground {
  param(
    [System.Drawing.Bitmap]$InputBitmap,
    [bool]$RecolorWordmark = $false
  )

  $result = [System.Drawing.Bitmap]::new(
    $InputBitmap.Width,
    $InputBitmap.Height,
    [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
  )
  for ($y = 0; $y -lt $InputBitmap.Height; $y++) {
    for ($x = 0; $x -lt $InputBitmap.Width; $x++) {
      $pixel = $InputBitmap.GetPixel($x, $y)
      $dr = [double]$pixel.R - $background.R
      $dg = [double]$pixel.G - $background.G
      $db = [double]$pixel.B - $background.B
      $distance = [Math]::Sqrt(($dr * $dr) + ($dg * $dg) + ($db * $db))
      if ($distance -le 5.0) {
        continue
      }

      $alpha = [Math]::Min(1.0, $distance / 80.0)
      if ($alpha -lt 0.025) {
        continue
      }

      $color = Get-UnmattedColor $pixel $alpha
      $finalAlpha = [Math]::Max(0, [Math]::Min(255, [int][Math]::Round($alpha * 255)))

      if ($RecolorWordmark -and $y -ge 750 -and $color.R -gt 220 -and $color.G -gt 215 -and $color.B -gt 190) {
        if ($x -ge 805) {
          $color = [System.Drawing.Color]::FromArgb($color.A, 20, 83, 45)
        } else {
          $color = [System.Drawing.Color]::FromArgb($color.A, 16, 39, 29)
        }
      }

      $result.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($finalAlpha, $color.R, $color.G, $color.B))
    }
  }
  return $result
}

function Save-Png {
  param([System.Drawing.Bitmap]$Bitmap, [string]$Name)
  $Bitmap.Save((Join-Path $brandingPath $Name), [System.Drawing.Imaging.ImageFormat]::Png)
}

try {
  $symbolSource = Remove-BrandBackground $source
  $symbol = [System.Drawing.Bitmap]::new(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($symbol)
  try {
    $graphics.Clear([System.Drawing.Color]::Transparent)
    $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $crop = [System.Drawing.Rectangle]::new(155, 260, 945, 500)
    $target = [System.Drawing.Rectangle]::new(132, 312, 760, 400)
    $graphics.DrawImage($symbolSource, $target, $crop, [System.Drawing.GraphicsUnit]::Pixel)
  } finally {
    $graphics.Dispose()
  }

  Save-Png $symbol 'virave-symbol-transparent.png'
  Save-Png $symbol 'virave-android-foreground.png'
  Save-Png $symbol 'virave-android-foreground-dev.png'
  Save-Png $symbol 'virave-splash-symbol.png'

  $monochrome = [System.Drawing.Bitmap]::new(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  for ($y = 0; $y -lt 1024; $y++) {
    for ($x = 0; $x -lt 1024; $x++) {
      $pixel = $symbol.GetPixel($x, $y)
      if ($pixel.A -gt 0) {
        $monochrome.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($pixel.A, 255, 255, 255))
      }
    }
  }
  Save-Png $monochrome 'virave-android-monochrome.png'
  Save-Png $monochrome 'virave-android-monochrome-dev.png'

  $iconVariants = @(
    @{ Name = 'virave-android-icon.png'; Color = [System.Drawing.Color]::FromArgb(16, 39, 29) },
    @{ Name = 'virave-android-icon-dev.png'; Color = [System.Drawing.Color]::FromArgb(20, 83, 45) },
    @{ Name = 'virave-android-background.png'; Color = [System.Drawing.Color]::FromArgb(16, 39, 29) },
    @{ Name = 'virave-android-background-dev.png'; Color = [System.Drawing.Color]::FromArgb(20, 83, 45) }
  )
  foreach ($variant in $iconVariants) {
    $canvas = [System.Drawing.Bitmap]::new(1024, 1024, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $canvasGraphics = [System.Drawing.Graphics]::FromImage($canvas)
    try {
      $canvasGraphics.Clear($variant.Color)
      if ($variant.Name -like '*icon*') {
        $canvasGraphics.DrawImage($symbol, 0, 0, 1024, 1024)
      }
      Save-Png $canvas $variant.Name
    } finally {
      $canvasGraphics.Dispose()
      $canvas.Dispose()
    }
  }

  $lightLogo = Remove-BrandBackground $source $true
  Save-Png $lightLogo 'virave-logo-light.png'
  Copy-Item -LiteralPath $sourcePath -Destination (Join-Path $brandingPath 'virave-logo-dark.png') -Force
} finally {
  if ($source) { $source.Dispose() }
  if ($symbolSource) { $symbolSource.Dispose() }
  if ($symbol) { $symbol.Dispose() }
  if ($monochrome) { $monochrome.Dispose() }
  if ($lightLogo) { $lightLogo.Dispose() }
}
