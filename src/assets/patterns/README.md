# Pattern swatches

One flat image of a design's printed artwork, named for the listing slug:
`long-christmas-raccoon-wrapping-paper.jpg`. A design with a swatch here gets composited
scene plates in its Stories. A design without one posts its Etsy photographs exactly as it
always has, so adding files here turns the feature on a design at a time and removing one
turns it off again.

## What a swatch has to be

- **The source art, not a photograph of it.** The file the paper was printed from, or a
  flat export of it. This is hard rule one: the printed artwork is never redrawn, so what
  reaches the frame has to be the artwork itself.
- **Flat and square-on.** No perspective, no curl, no fold shadow. The compositor applies
  the scene's own lighting and geometry; anything already baked in gets applied twice.
- **Nothing but the print.** No ribbon, no scissors, no table edge, no hand, no background
  beyond the paper. The swatch is tiled, so a prop in the corner repeats across the whole
  surface.
- **One clean repeat, or a whole multiple of one.** The compositor wraps the swatch by
  translation, which is how real wrapping paper repeats. A swatch cut mid-motif shows a
  seam at every tile boundary.
- **At least 512x512**, square. Larger is better; it is downsampled, never upscaled.

## Why these are not cropped out of the listing photos

Every photograph in this catalog is a styled mockup: the paper is on a box, on a table,
under a ribbon, lit by a lamp. There is no flat shot of the print to crop.

Choosing a crop automatically was tried and abandoned. A flatness measure that rewards
even detail and even color ranks a wooden tabletop above the print sitting on it, because
wood grain is exactly that, evenly detailed and evenly colored. Run over this catalog it
picked a pair of scissors on a table as the best available swatch.
