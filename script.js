// A function to log errors and alert the user.
function error(message) {
    console.error(message);
    // In a real app, you might use a less intrusive notification.
    alert('An error occurred. Check the console for details. Your browser may not support WebGL.');
}

// Main function to run the application
function main() {
    // 1. Get canvas and WebGL context
    const canvas = document.getElementById('mandelbrot-canvas');
    if (!canvas) {
        return error('Could not find canvas element');
    }
    // Set the canvas to the size of the window
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const gl = canvas.getContext('webgl');
    if (!gl) {
        return error('WebGL not supported');
    }

    // 2. Vertex Shader Source
    // This shader's job is to create the drawing surface. It takes two triangles
    // that form a square, and this square (quad) is what our fragment shader will draw on.
    const vsSource = `
        attribute vec4 aVertexPosition;
        void main() {
            gl_Position = aVertexPosition;
        }
    `;

    // 3. Fragment Shader Source
    // This is where the magic happens. This code runs on the GPU for every single pixel.
    const fsSource = `
        precision highp float; // Use high precision floats for more detail

        // These are variables passed from our JavaScript code to the GPU.
        uniform vec2 u_resolution;
        uniform vec2 u_center;
        uniform float u_zoom;
        uniform float u_max_iterations;
        uniform int u_color_scheme; // 0: Psychedelic, 1: B&W, 2: Smooth

        // This function is the core Mandelbrot calculation.
        // For a given complex number 'c', it checks if it's in the set.
        // It returns the number of iterations, or u_max_iterations if it's in the set.
        // It also returns the final 'z' value, used for smooth coloring.
        vec4 mandelbrot(vec2 c) {
            vec2 z = vec2(0.0, 0.0);
            float iterations = 0.0;

            for (float i = 0.0; i < 5000.0; i++) {
                if (i >= u_max_iterations) break;

                z = vec2(
                    z.x * z.x - z.y * z.y + c.x,
                    2.0 * z.x * z.y + c.y
                );

                if (dot(z, z) > 4.0) {
                    return vec4(z, iterations, 0.0);
                }
                iterations++;
            }
            return vec4(z, u_max_iterations, 0.0);
        }

        void main() {
            vec2 uv = gl_FragCoord.xy / u_resolution;
            float aspectRatio = u_resolution.x / u_resolution.y;
            uv.x = (uv.x - 0.5) * aspectRatio + 0.5;
            vec2 c = (uv - 0.5) * u_zoom + u_center;

            vec4 result = mandelbrot(c);
            vec2 z = result.xy;
            float iterations = result.z;

            vec3 color;
            if (iterations >= u_max_iterations) {
                color = vec3(0.0, 0.0, 0.0);
            } else {
                if (u_color_scheme == 0) { // Psychedelic
                    float hue = sqrt(iterations / u_max_iterations);
                    color = vec3(
                        0.5 + 0.5 * cos(3.0 + hue * 12.0 + 0.0),
                        0.5 + 0.5 * cos(3.0 + hue * 12.0 + 2.0),
                        0.5 + 0.5 * cos(3.0 + hue * 12.0 + 4.0)
                    );
                } else if (u_color_scheme == 1) { // Black & White
                    color = mod(iterations, 2.0) == 0.0 ? vec3(1.0) : vec3(0.0);
                } else if (u_color_scheme == 2) { // Smooth
                    float log_zn = log(dot(z,z)) / 2.0;
                    float nu = log(log_zn / log(2.0)) / log(2.0);
                    float continuous_iterations = iterations + 1.0 - nu;

                    float hue = continuous_iterations / 100.0;
                    color = vec3(
                        0.5 + 0.5 * cos(6.28318 * (hue + 0.0)),
                        0.5 + 0.5 * cos(6.28318 * (hue + 0.33)),
                        0.5 + 0.5 * cos(6.28318 * (hue + 0.67))
                    );
                }
            }
            gl_FragColor = vec4(color, 1.0);
        }
    `;

    // 4. Helper functions for compiling and linking shaders
    function loadShader(gl, type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            error('An error occurred compiling the shaders: ' + gl.getShaderInfoLog(shader));
            gl.deleteShader(shader);
            return null;
        }
        return shader;
    }

    function initShaderProgram(gl, vsSource, fsSource) {
        const vertexShader = loadShader(gl, gl.VERTEX_SHADER, vsSource);
        const fragmentShader = loadShader(gl, gl.FRAGMENT_SHADER, fsSource);
        const shaderProgram = gl.createProgram();
        gl.attachShader(shaderProgram, vertexShader);
        gl.attachShader(shaderProgram, fragmentShader);
        gl.linkProgram(shaderProgram);

        if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
            error('Unable to initialize the shader program: ' + gl.getProgramInfoLog(shaderProgram));
            return null;
        }
        return shaderProgram;
    }

    // 5. Initialize the shader program
    const shaderProgram = initShaderProgram(gl, vsSource, fsSource);
    if (!shaderProgram) return;

    // 6. Store locations of our shader's attributes and uniforms
    const programInfo = {
        program: shaderProgram,
        attribLocations: {
            vertexPosition: gl.getAttribLocation(shaderProgram, 'aVertexPosition'),
        },
        uniformLocations: {
            resolution: gl.getUniformLocation(shaderProgram, 'u_resolution'),
            center: gl.getUniformLocation(shaderProgram, 'u_center'),
            zoom: gl.getUniformLocation(shaderProgram, 'u_zoom'),
            max_iterations: gl.getUniformLocation(shaderProgram, 'u_max_iterations'),
            color_scheme: gl.getUniformLocation(shaderProgram, 'u_color_scheme'),
        },
    };

    // 7. Create the geometry for the quad that fills the screen
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    const positions = [-1, 1, 1, 1, -1, -1, 1, -1];
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(positions), gl.STATIC_DRAW);

    // Initial state
    const initialState = {
        center: [-0.5, 0.0],
        zoom: 4.0,
        max_iterations: 200,
        color_scheme: 0,
    };
    let center = [...initialState.center];
    let zoom = initialState.zoom;
    let max_iterations = initialState.max_iterations;
    let color_scheme = initialState.color_scheme;

    // 8. The main render function
    function render() {
        // This function is debounced slightly to prevent overwhelming the GPU on rapid input
        // For example, when dragging a slider.
        requestAnimationFrame(() => {
            gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
            gl.clearColor(0.0, 0.0, 0.0, 1.0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(programInfo.program);

            gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
            gl.vertexAttribPointer(programInfo.attribLocations.vertexPosition, 2, gl.FLOAT, false, 0, 0);
            gl.enableVertexAttribArray(programInfo.attribLocations.vertexPosition);

            gl.uniform2f(programInfo.uniformLocations.resolution, gl.canvas.width, gl.canvas.height);
            gl.uniform2fv(programInfo.uniformLocations.center, center);
            gl.uniform1f(programInfo.uniformLocations.zoom, zoom);
            gl.uniform1f(programInfo.uniformLocations.max_iterations, max_iterations);
            gl.uniform1i(programInfo.uniformLocations.color_scheme, color_scheme);

            gl.drawArrays(gl.TRIANGLES, 0, 4);
        });
    }

    // 9. UI Event Listeners
    const iterationsInput = document.getElementById('iterations-input');
    const colorSchemeSelect = document.getElementById('color-scheme-select');
    const resetButton = document.getElementById('reset-button');

    iterationsInput.addEventListener('input', (e) => {
        max_iterations = parseInt(e.target.value, 10);
        render();
    });

    colorSchemeSelect.addEventListener('change', (e) => {
        color_scheme = parseInt(e.target.value, 10);
        render();
    });

    resetButton.addEventListener('click', () => {
        center = [...initialState.center];
        zoom = initialState.zoom;
        max_iterations = initialState.max_iterations;
        color_scheme = initialState.color_scheme;

        iterationsInput.value = initialState.max_iterations;
        colorSchemeSelect.value = initialState.color_scheme;

        render();
    });

    // 10. Mouse Controls for Zoom and Pan
    let isDragging = false;
    let lastMousePos = { x: 0, y: 0 };

    function screenToComplex(mouseX, mouseY) {
        // This function maps a pixel coordinate on the screen to a number in the complex plane.
        // It effectively reverses the transformations that happen in the fragment shader.
        const rect = canvas.getBoundingClientRect();
        const x = mouseX - rect.left;
        const y = mouseY - rect.top;

        // Convert pixel coordinates to UV coordinates (0-1 range)
        let uvx = x / canvas.width;
        let uvy = 1.0 - (y / canvas.height); // Invert Y-axis for WebGL

        // Go from UV coords to the clip-space-like coordinates used in the shader
        const aspectRatio = canvas.width / canvas.height;
        uvx = (uvx - 0.5) * aspectRatio;
        uvy = uvy - 0.5;

        // Map to complex plane based on center and zoom
        const cx = uvx * zoom + center[0];
        const cy = uvy * zoom + center[1];

        return [cx, cy];
    }

    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();

        // The goal of this logic is to keep the point under the mouse cursor stationary during the zoom.
        // 1. Get the complex coordinate (c1) under the mouse *before* we apply the zoom.
        const [c_before_zoom_x, c_before_zoom_y] = screenToComplex(e.clientX, e.clientY);

        // 2. Apply the zoom.
        const zoomFactor = Math.pow(0.9, e.deltaY * 0.01); // The 0.01 factor controls zoom speed
        zoom *= zoomFactor;

        // 3. Get the new complex coordinate (c2) at the *same mouse position* but with the new zoom level.
        const [c_after_zoom_x, c_after_zoom_y] = screenToComplex(e.clientX, e.clientY);

        // 4. The difference (c1 - c2) is the amount our view has shifted.
        //    We adjust the center by this amount to counteract the shift.
        center[0] += c_before_zoom_x - c_after_zoom_x;
        center[1] += c_before_zoom_y - c_after_zoom_y;

        render();
    });

    canvas.addEventListener('mousedown', (e) => {
        isDragging = true;
        lastMousePos = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('mousemove', (e) => {
        if (isDragging) {
            // Calculate the change in mouse position in pixels.
            const dx = e.clientX - lastMousePos.x;
            const dy = e.clientY - lastMousePos.y;

            // Convert the pixel-space delta into a complex-space delta.
            // The amount we need to shift the center is proportional to the current zoom level.
            const aspectRatio = canvas.width / canvas.height;
            const delta_cx = (dx / canvas.width) * zoom * aspectRatio;
            const delta_cy = (dy / canvas.height) * zoom;

            // Update the center position. Note the signs:
            // Moving mouse right (positive dx) should move the image left (negative cx shift).
            // Moving mouse up (negative dy) should move the image down (positive cy shift, due to inverted Y).
            center[0] -= delta_cx;
            center[1] += delta_cy;

            lastMousePos = { x: e.clientX, y: e.clientY };
            render();
        }
    });

    window.addEventListener('mouseup', () => {
        isDragging = false;
    });

    window.addEventListener('mouseleave', () => {
        isDragging = false;
    });

    // Initial render
    render();

    // Handle window resizing
    window.addEventListener('resize', () => {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        render();
    });
}

// Run the main function when the page has finished loading.
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main);
} else {
    main();
}
