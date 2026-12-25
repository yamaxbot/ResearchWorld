import argparse
import json

from .config import DATA, load_env


def main():
    parser = argparse.ArgumentParser(description="ResearchWorld offline science pipeline")
    parser.add_argument("command", choices=["limits", "update", "publish", "texts", "index", "serve"])
    parser.add_argument("--per-direction", type=int, default=2000)
    parser.add_argument("--no-texts", action="store_true")
    parser.add_argument("--no-embeddings", action="store_true")
    parser.add_argument("--port", type=int, default=8124)
    parser.add_argument("--daily", action="store_true")
    args = parser.parse_args()
    load_env()
    if args.command == "limits":
        from .openalex import OpenAlex

        result = OpenAlex(DATA / "openalex-cache").get("rate-limit")
        print(json.dumps(result.get("rate_limit", {}), ensure_ascii=False, indent=2))
    elif args.command == "update":
        if not 5 <= args.per_direction <= 25000:
            parser.error("--per-direction must be between 5 and 25000")
        from .pipeline import run

        run(args.per_direction, texts=not args.no_texts, embeddings=not args.no_embeddings)
    elif args.command == "serve":
        from .server import serve

        serve(args.port, daily=args.daily)
    else:
        from .store import Store
        from .pipeline import PipelineLock

        with PipelineLock(DATA / "pipeline.lock"):
            store = Store(DATA)
            try:
                if args.command == "publish":
                    from .pipeline import publish

                    publish(store)
                elif args.command == "texts":
                    from .narratives import generate_narratives

                    generate_narratives(store)
                    from .pipeline import publish

                    publish(store)
                elif args.command == "index":
                    from .search import build_embeddings

                    build_embeddings(store)
            finally:
                store.close()


if __name__ == "__main__":
    main()
