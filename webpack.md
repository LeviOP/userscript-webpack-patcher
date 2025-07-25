# Understanding the webpack runtime

The fundamental unit of webpack is the webpack global (sometimes called the webpack chunk or global chunk). It is where all of webpack converges in a single place that is visible to the ouside world. The webpack global is an array of webpack chunks. At the initial loading of a website using webpack, the webpack runtime is loaded. The webpack runtime does a few things:

1. define a registry of all pushed module factories
2. define an internal registry of all loaded modules
3. define a require function for webpack modules to use (which uses the internal module registry)
4. define various helper functions (for exporting from modules, only running code after a module has been loaded, etc)
5. defining a custom `push` function for handling chunks and adding their factories to the registry
6. and finally, creating the webpack global and binding the custom `push` function to it

After the webpack global is defined, webpack chunks will be loaded. Each webpack chunk pushes itself as a chunk id, a map of module ids to factories, and an optional initializer callback. This callback is called with the require function and kickstarts the website's code by waiting for modules required by the entrypoint module to be loaded and then calls it.

# Methods for interception

There are two obvious methods for intercepting and patching webpack chunks:

1. patching the `push` method on the webpack global
2. proxying the module factory registry

## Pros and cons of each method

### patching the `push` method
Use this method if you can't call `eval` (you will have to create patched script elements instead) and you don't want want to do some sort of weird global variable shenanigans to get the patched factory back to the script. This way you can just patch the entire chunk at once.

### proxying the module factory registry
If you can call `eval`, this is probably the best option. It means you don't have to mess around with the webpack global and you can simply proxy the module factory registry to a function that patches the factory.
