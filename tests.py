import unittest
import chess
from app import app, replay, position

class AcademyTests(unittest.TestCase):
    def setUp(self):
        self.client=app.test_client()

    def test_health_and_home(self):
        self.assertEqual(self.client.get("/health").status_code,200)
        self.assertEqual(self.client.get("/").status_code,200)
        self.assertEqual(self.client.get("/static/app.js").status_code,200)

    def test_legal_moves(self):
        self.assertEqual(len(position(chess.Board())["legal"]),20)
        self.assertEqual(replay(["e2e4"]).turn,chess.BLACK)
        self.assertTrue(replay(["f2f3","e7e5","g2g4","d8h4"]).is_checkmate())

    def test_invalid_move(self):
        r=self.client.post("/api/move",json={"history":[],"move":"e2e5"})
        self.assertEqual(r.status_code,400)

    def test_stockfish_hints_and_reply(self):
        r=self.client.post("/api/position",json={"history":[],"color":"white"})
        self.assertEqual(r.status_code,200,r.get_data(as_text=True))
        data=r.get_json()
        self.assertEqual(len(data["hints"]),3)
        move=data["hints"][0]["uci"]
        r=self.client.post("/api/move",json={"history":[],"move":move,"level":"starter"})
        self.assertEqual(r.status_code,200,r.get_data(as_text=True))
        data=r.get_json()
        self.assertEqual(len(data["position"]["history"]),2)
        self.assertIn(data["feedback"]["label"],["Best move","Excellent","Good","Inaccuracy","Mistake","Blunder"])
        self.assertEqual(data["position"]["turn"],"white")

    def test_review_does_not_play_bot(self):
        r=self.client.post("/api/review",json={"history":["e2e4"]})
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.get_json()["position"]["history"],["e2e4"])
        self.assertEqual(r.get_json()["position"]["turn"],"black")

    def test_fast_turn_and_coach(self):
        body={"history":[],"move":"e2e4","color":"white","level":"starter"}
        r=self.client.post("/api/turn",json=body)
        self.assertEqual(r.status_code,200,r.get_data(as_text=True))
        after=r.get_json()["position"]["history"]
        self.assertEqual(after[0],"e2e4")
        self.assertEqual(len(after),2)
        self.assertNotIn("feedback",r.get_json())
        c=self.client.post("/api/coach",json={**body,"after":after})
        self.assertEqual(c.status_code,200,c.get_data(as_text=True))
        self.assertEqual(c.get_json()["feedback"]["played"]["uci"],"e2e4")
        self.assertEqual(self.client.post("/api/turn",json={**body,"move":"e2e5"}).status_code,400)
        self.assertEqual(self.client.post("/api/coach",json={**body,"after":["d2d4","d7d5"]}).status_code,400)

    def test_move_explanation_and_line(self):
        r=self.client.post("/api/inspect",json={"history":[],"move":"e2e4"})
        self.assertEqual(r.status_code,200,r.get_data(as_text=True))
        line=r.get_json()["line"]
        self.assertEqual(line["steps"][0]["uci"],"e2e4")
        self.assertTrue(line["steps"][0]["explanation"])
        self.assertIn("e4",line["explanation"])
        self.assertEqual(self.client.post("/api/inspect",json={"history":[],"move":"e2e5"}).status_code,400)

    def test_black_player(self):
        r=self.client.post("/api/position",json={"history":[],"color":"black","hints":False})
        self.assertEqual(r.status_code,200,r.get_data(as_text=True))
        self.assertEqual(r.get_json()["position"]["turn"],"black")

if __name__=="__main__":
    unittest.main()
