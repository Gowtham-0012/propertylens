import time
import tracemalloc
from statistics import median
from test_photos import DraftCase, sample


class Benchmark(DraftCase):
    async def test_local(self):
        results = {}
        async def measure(label, call):
            start = time.perf_counter()
            result = await call
            result.raise_for_status()
            results.setdefault(label, []).append((time.perf_counter()-start)*1000)
            return result

        for i in range(10):
            await measure("upload", self.send(sample(i, size=(1200, 800))))
        base = self.url.removesuffix("/photos") + "/report"
        await measure("generate", self.client.post(base, headers=self.auth,
            json={"property_info":{"address":"Example","location_status":"Manual (unverified)"}}))
        for i in range(5):
            for kind in ("preview","json","pdf"):
                response = await measure(kind,self.client.get(base+"/export/"+kind,headers=self.auth))
                if i == 4:
                    print(kind,len(response.content))
        tracemalloc.start()
        await self.client.get(base+"/export/pdf",headers=self.auth)
        print("Python peak",tracemalloc.get_traced_memory()[1])
        tracemalloc.stop()
        print("median ms",{k:round(median(v),2) for k,v in results.items()})
