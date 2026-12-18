# BalanceBot

A two-wheeled robot that balances by itself in CoppeliaSim and is driven with four hand gestures in front of the laptop camera.

![BalanceBot](images/robot.png)

- **Part 1, Linear Control Systems:** our own state-feedback controller (`u = -K x`, K = [-1.078, -20.923, -116.310, -7.636]) keeps the robot upright.
- **Part 2, Robot Sensing & Perception:** MediaPipe finds 21 points on the hand; open hand = STOP, fist = FORWARD, tilt left/right = LEFT/RIGHT.

**Try it in your browser:** https://aqiba11y.github.io/balancebot-showcase/demo/

See the project page for pictures and results: https://aqiba11y.github.io/balancebot-showcase/

Made with Python, CoppeliaSim, NumPy/SciPy, OpenCV, MediaPipe and PySide6. The source code is private.
