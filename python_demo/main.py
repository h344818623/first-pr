"""CLI entry point for the standalone Python demo module."""

from argparse import ArgumentParser

from .demo_module import DemoConfig, build_messages


def main() -> None:
    parser = ArgumentParser(description="Run a standalone Python demo module.")
    parser.add_argument("--name", default="World", help="Name shown in the message.")
    parser.add_argument(
        "--repeat",
        type=int,
        default=1,
        help="How many times to print the demo message.",
    )
    args = parser.parse_args()

    config = DemoConfig(name=args.name, repeat=args.repeat)
    for message in build_messages(config):
        print(message)


if __name__ == "__main__":
    main()
