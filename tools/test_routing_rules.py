import unittest
from generate_routing_rules import normalize, collect, render

class RoutingRulesTest(unittest.TestCase):
    def test_exact_hosts_and_exclusions(self):
        data = {"sites": [{"api": "https://API.example.org:8443/foo?token=x"},
                          {"api": "https://api.example.org/bar"},
                          {"api": "https://other.example.org/"}]}
        hosts = collect(data, {"cdn.example.org"}, {"other.example.org"})
        self.assertEqual(hosts, ["api.example.org", "cdn.example.org"])
        out = render(hosts)
        self.assertEqual(out["MarcoMovie.list"], "DOMAIN,api.example.org\nDOMAIN,cdn.example.org\n")
        self.assertNotIn("token", str(out))
        self.assertIn("  - 'DOMAIN,cdn.example.org'", out["MarcoMovie.yaml"])

    def test_invalid_and_empty(self):
        for value in ("127.0.0.1", "localhost", "*.example.org", "https://u:p@example.org/", "bad.example.org,PROXY"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                normalize(value)
        with self.assertRaises(ValueError):
            collect({"sites": []}, set(), set())
        with self.assertRaises(ValueError):
            render([])

if __name__ == "__main__":
    unittest.main()
