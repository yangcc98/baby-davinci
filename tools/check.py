"""Non-writing regression checks for the local editor. Run with python -B tools/check.py."""
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import project as db
import encode

class TimelineTests(unittest.TestCase):
    def setUp(self):
        self.video = dict(id='demo-source',kind='video',name='sample',sound=True,duration=5.5)
        mock = patch.object(db,'assets',return_value={self.video['id']: self.video})
        mock.start()
        self.addCleanup(mock.stop)
        self.item = {"op":"add", "track":"V1", "asset":self.video["id"], "at":24, "len":96}
        self.p = db.core(None, [self.item])["doc"]
        self.id = self.p["items"][0]["id"]

    def test_animation_parity(self):
        operations = [
            dict(op="key", id=self.id, frame=f, field="zoom", value=v, curve=[.2, .85])
            for f, v in [(24,105),(62,132),(119,100)]
        ]
        p = db.core(self.p,operations)["doc"]
        c = p["items"][0]
        # Evaluate every frame in the same JS module the browser uses.
        js = """const C=require('./ui/core.js'),c=JSON.parse(require('fs').readFileSync(0,'utf8'));
        process.stdout.write(JSON.stringify(Array.from({length:c.len},(_,j)=>C.value(c,'zoom',c.at+j))))"""
        arr = json.loads(subprocess.check_output([db.NODE, "-e", js], input=db.dumps(c).encode(), cwd=db.HOME))
        parts = db.core(p, [dict(op="split", id=self.id, frame=49)])["doc"]["items"]
        self.assertEqual(sum(t['len'] for t in parts), 96)
        self.assertAlmostEqual(parts[1]['src'], 25/24)
        for i, val in enumerate(arr):
            f = i+24
            self.assertAlmostEqual(encode.value(c,"zoom",f), val, places=7)
            self.assertAlmostEqual(encode.value(parts[int(f>=49)],"zoom",f), val, places=7)

    def test_detach_and_advance_audio(self):
        p = db.core(self.p, [dict(op="detach",id=self.id),
                             dict(op="move",id="last",at=16)])["doc"]
        v,a = p["items"]
        self.assertTrue(v["silence"])
        self.assertFalse(a["silence"])
        self.assertEqual((v["at"]-a["at"],v["asset"],a["track"]),(8,a["asset"],"A1"))

    def test_edit_bounds(self):
        for bad in [[dict(op="move",id=self.id,at=-2)],
                    [self.item],
                    [dict(op="track",track="V1",set={"lock":True}),dict(op="remove",id=self.id)],
                    [dict(op="key",id=self.id,frame=120,field="alpha",value=50)]]:
            with self.assertRaises(ValueError):
                db.core(self.p,bad)

    def test_ramp_clock_and_split(self):
        for amount in [.5,-.5,.2]:
            p=db.core(self.p, [dict(op="ramp",id=self.id,amount=amount)])["doc"]
            c=p['items'][0]
            self.assertAlmostEqual(db.source_delta(c,4),4)
            self.assertTrue(c["silence"])
            js="""const C=require('./ui/core.js'),c=JSON.parse(require('fs').readFileSync(0,'utf8'));
            process.stdout.write(JSON.stringify(Array.from({length:c.len},(_,j)=>{
                const t=C.elapsed(c,j/24);return [t,C.mediaTime(c,c.src+t)]
            })))"""
            values=json.loads(subprocess.check_output([db.NODE,"-e",js],input=db.dumps(c).encode(),cwd=db.HOME))
            split=db.core(p,[dict(op="split",id=self.id,frame=65)])["doc"]
            right=next(x for x in split['items'] if x['at']==65)
            for j,(offset,inverse) in enumerate(values):
                self.assertAlmostEqual(inverse,j/24,places=7)
                self.assertAlmostEqual(offset,db.source_delta(c,j/24),places=7)
                if j>=41:
                    self.assertAlmostEqual(offset,right['src']+db.source_delta(right,(j-41)/24),places=7)

    def test_alpha_mask(self):
        m=encode.matte(200,100,200,100,'ellipse',60,80,20,False)
        self.assertEqual(m[50,100],255)
        self.assertEqual(m[0,0],0)
        other=encode.matte(200,100,200,100,'ellipse',60,80,20,True)
        self.assertLessEqual(abs(int(other[50,154])+int(m[50,154])-255),1)

    def test_swap_and_ripple(self):
        p = db.core(self.p,[dict(self.item,at=120,len=48),
                             dict(op="swap",id=self.id,direction=1)])["doc"]
        self.assertEqual([x["at"] for x in p["items"]], [72,24])
        p = db.core(p,[dict(op="remove",id=p["items"][1]["id"],ripple=True)])["doc"]
        self.assertEqual(p["items"][0]["at"],24)

    def test_frame_rate(self):
        p = db.core(self.p,[dict(op="project",fps=60)])["doc"]
        self.assertEqual(db.count(p),300)
        self.assertEqual(db.runtime(p),db.runtime(self.p))
        p = db.core(p,[dict(op="trim",id=self.id,at=90,end=270)])["doc"]
        self.assertEqual(p["items"][0]["len"],180)
        self.assertAlmostEqual(p["items"][0]["src"],.5)

if __name__ == "__main__":
    unittest.main(verbosity=2)
