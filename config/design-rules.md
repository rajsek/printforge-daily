FDM design rules (Bambu P1S, 0.4 mm nozzle). Sources: xometry.pro/en/articles/fdm-design-tips/, sgd3d.co.uk/3d-printing/fdm-3d-printing-design-guide/, cad.norditeq.com/en/guides/3d-printing-design-rules/.
- Walls at least 2 mm (the pipeline rejects thinner). Prefer multiples of 0.4 mm line width.
- Overhangs stay under about 45 degrees from vertical; avoid bridges over 5 mm. Prefer chamfers over flat undersides.
- Holes print small: add 0.2 to 0.5 mm clearance for fit holes; the clearance parameter is there for that.
- Chamfer or round outer edges (helps first layer and handling); keep decoration at least 2.5 mm away from edges.
- Pick the "style" option that suits the use; do not choose a decorative style when strength matters.
- Use presets as starting points when one matches the real use; set every list entry to a real, common size.
- Supports are allowed. A model that needs them is not a failure, but prefer designs that avoid them when it costs little: chamfers instead of flat undersides, 45 degree overhangs, bridges under 5 mm, largest flat face on the bed. Templates marked supports:false still fail on large overhang.
- In the description or print notes, state the print orientation. The pipeline adds estimated Bambu Studio support settings from the geometry.
- Design for a plain-looking, useful object, not novelty.
