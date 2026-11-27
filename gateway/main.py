from __future__ import annotations

import logging
import time

from gateway.config import GatewayConfig
from gateway.mqtt_publisher import MqttPublisher
from gateway.serial_reader import SerialReader


def main() -> None:
    config = GatewayConfig.from_env()
    logging.basicConfig(
        level=getattr(logging, config.log_level, logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )
    logger = logging.getLogger("gateway.main")

    publisher = MqttPublisher(config)
    reader = SerialReader(config, publisher.enqueue)

    publisher.start()
    reader.start()
    logger.info(
        "gateway started port=%s topic=%s device=%s",
        config.arduino_port,
        config.iot_topic,
        config.default_device_id,
    )

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        logger.info("gateway stopping")
    finally:
        reader.stop()
        publisher.stop()


if __name__ == "__main__":
    main()
