import asyncio
import json
import os
import time
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image, ImageDraw
from pypdf import PdfReader

import test_review
import test_library
from test_photos import DraftCase, sample
from backend.services import evidence, report


def facade():
    im = Image.new("RGB",(1000,560),"#cadae6")
    pen = ImageDraw.Draw(im)
    pen.rectangle((0,410,1000,560),"#86996e")
    pen.rectangle((125,205,875,458),"#ebdbbf")
    pen.polygon([(68,215),(490,48),(932,215)],"#5d4741")
    for x in [194,670]:
        pen.rectangle((x,260,x+130,370),"#7697ad","#fffafa",10)
        pen.line((x+65,260,x+65,370),"white",6)
    pen.rectangle((437,250,559,458),"#644c40")
    pen.line([(610,220),(597,260),(614,281),(590,319),(602,382)],"#473f3c",5)
    out=BytesIO()
    im.save(out,"PNG")
    return out.getvalue()


def extract(data):
    return [p.extract_text() for p in PdfReader(BytesIO(data)).pages]


class ExportTests(DraftCase):
    generate=test_review.ReviewTests.generate
    change=test_review.ReviewTests.change
    manual=test_review.ReviewTests.manual

    async def asyncSetUp(self):
        await super().asyncSetUp()
        self.base=self.url.removesuffix("/photos")
        self.path=self.base+"/report"
        self.info=dict(property_info=dict(address="17 Example Lane, Caf\u00e9 Heights / Synthetic demonstration",
                                           location_status="Manual (unverified)"))
        self.photo=(await self.send(facade(),"../../private.png")).json()

    async def get(self,fmt):
        return await self.client.get(self.path+"/export/"+fmt,headers=self.auth)

    async def test_sample(self):
        await self.generate()
        await self.change("/observations",values={**self.manual(),"component":"Exterior walls",
            "visible_observation":"Dark irregular line to the right of the entrance in the synthetic illustration.",
            "possible_defect":"Possible surface crack. The cause cannot be inferred.",
            "severity":"Moderate","urgency":"Soon","recommended_next_action":"Verify the surface on site."})
        await self.change("/notes",notes="Synthetic demonstration only. No actual property was inspected.")
        pdf=await self.get("pdf")
        self.assertEqual(pdf.status_code,200,pdf.text[:120] if pdf.status_code!=200 else "")
        pages=extract(pdf.content)
        for i,page in enumerate(pages,1):
            self.assertIn("DRAFT",page)
            self.assertIn(f"PAGE   {i}",page)
        data=await self.get("json")
        doc=data.json()
        self.assertEqual(doc["schema_version"],"2.0")
        self.assertEqual(len(doc["fields"]),42)
        self.assertEqual(doc["photos"][0]["evidence_id"],"PHOTO-001")
        self.assertIn("Caf\u00e9",pages[0])
        self.assertNotIn("private.png",data.text)
        self.assertNotIn(self.auth["Authorization"].split()[1],data.text)
        self.assertRegex(pdf.headers["content-disposition"],r'PropertyLens_[0-9a-f]{32}_v3.pdf')
        if os.getenv("PL_SAMPLE"):
            import pypdfium2 as pdfium
            folder=Path("reports")/("sample-"+doc["report_id"][:8])
            folder.mkdir(parents=True)
            (folder/"sample.pdf").write_bytes(pdf.content)
            (folder/"sample.json").write_bytes(data.content)
            file=pdfium.PdfDocument(pdf.content)
            sheet=Image.new("RGB",(4*340,480*((len(file)+3)//4)),"#adb8bd")
            for i,page in enumerate(file):
                pic=page.render(scale=1).to_pil().convert("RGB")
                pic.save(folder/f"{i}.png")
                pic.thumbnail((334,474))
                sheet.paste(pic,((i%4)*340,(i//4)*480))
            sheet.save(folder/"check.png")
            print(folder.resolve(),len(pages),len(pdf.content),len(data.content))

    async def test_ten_and_long(self):
        for i in range(9):
            await self.send(sample(i,size=(55,96)))
        self.info["property_info"]["address"]="X"*400
        await self.generate([{}])
        await self.change("/notes",notes="<test>&"*550+"ENDNOTE")
        pages=extract((await self.get("pdf")).content)
        self.assertIn("ENDNOTE","".join(pages))
        for n in range(1,11):
            self.assertIn(f"PHOTO-{n:03d}","".join(pages))
        self.assertEqual((await self.get("json")).json()["original_ai"]["photo_count"],10)

    async def test_access_expiry_missing(self):
        await self.generate()
        self.assertEqual((await self.client.get(self.path+"/export/pdf")).status_code,403)
        await self.client.delete(self.url+"/"+self.photo["id"],headers=self.auth)
        self.assertEqual((await self.get("pdf")).status_code,409)
        with evidence.transaction() as db:
            db.get(evidence.Draft,self.photo["assessment_id"]).touched=0
        self.assertEqual((await self.get("json")).status_code,403)

    async def test_concurrent_edit(self):
        from threading import Event
        from backend.routes import exports
        await self.generate()
        ready, proceed = Event(), Event()
        original = exports.make_pdf

        def paused(doc, images):
            ready.set()
            assert proceed.wait(8)
            return original(doc, images)

        with patch.object(exports, "make_pdf", paused):
            task = asyncio.create_task(self.get("pdf"))
            self.assertTrue(await asyncio.to_thread(ready.wait, 5))
            try:
                await self.change("/notes", notes="Later amendment")
            finally:
                proceed.set()
            first = await task
        self.assertNotIn("Later amendment", "".join(extract(first.content)))
        self.assertEqual((await self.get("json")).json()["inspector_notes"], "Later amendment")

    async def test_arcgis_export(self):
        self.info["property_info"] = dict(address="Independent address", location_status="ArcGIS adjusted marker confirmed")
        await self.generate()
        with patch.dict(os.environ, VITE_ARCGIS_API_KEY="synthetic-browser-value"):
            await self.change("/notes", notes="synthetic-browser-value")
            data = await self.get("json")
            self.assertEqual(data.json()["property_info"], self.info["property_info"])
            self.assertNotIn("synthetic-browser-value", data.text)
            pages = " ".join(extract((await self.get("pdf")).content))
            self.assertIn("ArcGIS adjusted marker confirmed", pages)
            self.assertIn("Independent address", pages)
            self.assertNotIn("synthetic-browser-value", pages)

    async def test_missing_location_and_redaction(self):
        self.info["property_info"] = dict(address="", location_status="Adjusted marker confirmed")
        await self.generate()
        with patch.dict(os.environ, GEMINI_API_KEY="synthetic-private-value"):
            await self.change("/notes", notes="synthetic-private-value")
            result = await self.get("json")
            self.assertNotIn("synthetic-private-value", result.text)
            self.assertIn("Address not provided", extract((await self.get("pdf")).content)[0])

    async def test_snapshot(self):
        await self.generate()
        tag=(await self.get("preview")).json()["snapshot"]
        await self.change("/review")
        self.assertEqual((await self.get("pdf?expected="+tag)).status_code,409)
        await self.change("/approve",approve=True)
        self.assertIn("Approval / T1"," ".join(extract((await self.get("pdf")).content)))
        await self.send(sample(2))
        self.assertIn("OUTDATED",extract((await self.get("pdf")).content)[0])


class Historical(DraftCase):
    async def asyncSetUp(self):
        await super().asyncSetUp()
        self.credentials=dict(username="historical",password="synthetic-only-password")
        await self.client.post("/api/auth/register",json=self.credentials)
        self.key=(await self.new(str(test_library.uuid4())))["id"]
        self.path="/api/library/"+self.key
        self.base="/api/assessments/"+self.key
        self.url=self.base+"/photos"
        self.report=self.base+"/report"
        self.info=dict(property_info=dict(address="North Street",location_status="Manual (unverified)"))
        await self.client.patch(self.path,json=dict(address="North Street",location={},step=2,revision=1))
    new=test_library.LibraryTests.new
    prepare=test_library.LibraryTests.prepare

    async def test_named_property_exports(self):
        await self.client.patch(self.path, json=dict(address="North Street", step=2, revision=2,
                                location={"manual": True, "property_name": "Cedar House"}))
        self.info["property_info"]["property_name"] = "Cedar House"
        await self.prepare()
        listing = (await self.client.get("/api/library?q=Cedar")).json()["items"]
        self.assertEqual(listing[0]["property_name"], "Cedar House")
        for base in [self.report, self.path + "/versions/" + str(listing[0]["versions"])]:
            for fmt in ["preview", "json"]:
                result = await self.client.get(base + "/export/" + fmt)
                self.assertEqual(result.json()["property_info"], self.info["property_info"])
            cover = extract((await self.client.get(base + "/export/pdf")).content)[0]
            self.assertIn("Cedar House", cover)
            self.assertIn("North Street", cover)

    async def test_version(self):
        await self.prepare()
        n=(await self.client.get(self.path)).json()["versions"]
        url=f"{self.path}/versions/{n}/export/"
        before=await self.client.get(url+"pdf")
        await self.send(sample(3),suffix="?replace="+self.photo["id"])
        after=await self.client.get(url+"pdf")
        def pixels(response):
            return list(PdfReader(BytesIO(response.content)).pages[0].images)[0].image.tobytes()
        self.assertEqual(pixels(before),pixels(after))
        self.assertEqual((await self.client.get(url+"json")).json()["photos"][0]["id"],self.photo["id"])
        await self.client.post("/api/auth/register",json={**self.credentials,"username":"another"})
        for path in [url+"pdf",url+"json",self.report+"/export/pdf"]:
            self.assertEqual((await self.client.get(path)).status_code,404)
