"""Decode only supported still formats and retain freshly encoded pixels."""
import os
from hashlib import sha256
from io import BytesIO
from pathlib import PureWindowsPath

from fastapi import HTTPException
from PIL import Image, ImageOps

LIMIT = 10 * 1024**2
FORMATS = {".jpg": "JPEG", ".jpeg": "JPEG", ".png": "PNG", ".webp": "WEBP"}


def encode(image, quality):
    output = BytesIO()
    image.save(output, "JPEG", quality=quality, subsampling=0, optimize=True)
    return output.getvalue()


def prepare(data, filename, mime):
    if len(data) > LIMIT:
        raise HTTPException(413, "Maximum file size is 10 MB.")
    name = PureWindowsPath(filename or "").name
    kind = FORMATS.get(PureWindowsPath(name).suffix.lower())
    if not kind or len(name) > 255 or not name.isprintable():
        raise HTTPException(415, "Choose a JPG, JPEG, PNG or WebP with a valid name.")
    bound = int(os.getenv("PHOTO_MAX_DIMENSION", "2048"))
    if not 256 <= bound <= 4096:
        raise HTTPException(500, "PHOTO_MAX_DIMENSION must be between 256 and 4096.")
    try:
        with Image.open(BytesIO(data), formats=[kind]) as source:
            if mime not in (None, "", "application/octet-stream", Image.MIME[kind]):
                raise HTTPException(415, "Image type does not match the file.")
            width, height = source.size
            if max(source.size) > 12000 or width * height > 24000000:
                raise HTTPException(413, "Use an image within 24 MP and 12000 pixels per side.")
            if getattr(source, "is_animated", False):
                raise HTTPException(415, "Choose a still photograph.")
            source.verify()
        with Image.open(BytesIO(data), formats=[kind]) as source:
            source.load()
            ImageOps.exif_transpose(source, in_place=True)
            source.thumbnail((bound, bound), Image.Resampling.LANCZOS)
            clean = Image.new("RGB", source.size, "white")
            if source.has_transparency_data:
                rgba = source.convert("RGBA")
                clean.paste(rgba, mask=rgba.getchannel("A"))
            else:
                clean.paste(source.convert("RGB"))
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(422, "Damaged, unsupported or mismatched image.") from error

    dimensions = clean.size
    image = encode(clean, 92)
    clean.thumbnail((400, 400), Image.Resampling.LANCZOS)
    return dict(name=name, original_size=len(data), original_width=width,
                original_height=height, original_mime=Image.MIME[kind],
                size=len(image), width=dimensions[0], height=dimensions[1],
                mime="image/jpeg", status="processed", digest=sha256(data).hexdigest(),
                image=image, thumbnail=encode(clean, 84))


def analysis_input(photo):
    return dict(content=photo.image, mime_type=photo.mime, evidence_id=photo.evidence_id,
                category=photo.category, description=photo.description)
