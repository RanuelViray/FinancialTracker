$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$brandingPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'assets/branding'
$sourcePath = Join-Path $brandingPath 'virave-symbol-transparent.png'
$source = [System.Drawing.Bitmap]::new($sourcePath)

try {
  $minX = $source.Width
  $minY = $source.Height
  $maxX = -1
  $maxY = -1

  for ($y = 0; $y -lt $source.Height; $y++) {
    for ($x = 0; $x -lt $source.Width; $x++) {
      if ($source.GetPixel($x, $y).A -gt 8) {
        $minX = [Math]::Min($minX, $x)
        $minY = [Math]::Min($minY, $y)
        $maxX = [Math]::Max($maxX, $x)
        $maxY = [Math]::Max($maxY, $y)
      }
    }
  }

  if ($maxX -lt $minX -or $maxY -lt $minY) {
    throw 'The approved Virave symbol contains no visible pixels.'
  }

  $symbolWidth = $maxX - $minX + 1
  $symbolHeight = $maxY - $minY + 1
  $marginX = [Math]::Max(12, [int][Math]::Ceiling($symbolWidth * 0.06))
  $marginY = [Math]::Max(12, [int][Math]::Ceiling($symbolHeight * 0.06))
  $cropLeft = [Math]::Max(0, $minX - $marginX)
  $cropTop = [Math]::Max(0, $minY - $marginY)
  $cropRight = [Math]::Min($source.Width - 1, $maxX + $marginX)
  $cropBottom = [Math]::Min($source.Height - 1, $maxY + $marginY)
  $cropWidth = $cropRight - $cropLeft + 1
  $cropHeight = $cropBottom - $cropTop + 1

  $targetWidth = 1024
  $targetHeight = [int][Math]::Round($targetWidth * $cropHeight / $cropWidth)
  $target = [System.Drawing.Bitmap]::new(
    $targetWidth,
    $targetHeight,
    [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
  )

  try {
    $graphics = [System.Drawing.Graphics]::FromImage($target)
    try {
      $graphics.Clear([System.Drawing.Color]::Transparent)
      $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
      $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

      $destination = [System.Drawing.Rectangle]::new(12, 12, $targetWidth - 24, $targetHeight - 24)
      $sourceRectangle = [System.Drawing.Rectangle]::new($cropLeft, $cropTop, $cropWidth, $cropHeight)
      $graphics.DrawImage($source, $destination, $sourceRectangle, [System.Drawing.GraphicsUnit]::Pixel)
    } finally {
      $graphics.Dispose()
    }

    $openingPath = Join-Path $brandingPath 'virave-opening-symbol.png'
    $target.Save($openingPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $silhouette = [System.Drawing.Bitmap]::new(
      $target.Width,
      $target.Height,
      [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    try {
      for ($y = 0; $y -lt $target.Height; $y++) {
        for ($x = 0; $x -lt $target.Width; $x++) {
          $alpha = $target.GetPixel($x, $y).A
          if ($alpha -gt 0) {
            $silhouette.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($alpha, 20, 83, 45))
          }
        }
      }
      $silhouette.Save(
        (Join-Path $brandingPath 'virave-mark-silhouette.png'),
        [System.Drawing.Imaging.ImageFormat]::Png
      )
    } finally {
      $silhouette.Dispose()
    }

    Copy-Item -LiteralPath $openingPath -Destination (Join-Path $brandingPath 'virave-splash-symbol.png') -Force
    Write-Output "Prepared approved symbol layers at $targetWidth`x$targetHeight pixels."
  } finally {
    $target.Dispose()
  }
} finally {
  $source.Dispose()
}
